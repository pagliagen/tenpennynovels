import { Chat } from '@core/chat/models/Chat';
import { ChatBackup } from '@core/chat/models/ChatBackup';
import { Character } from '@core/character/models/Character';
import { logger } from '@modules/game/logger';
import { ChatScene } from '../models/ChatScene';
import { CharacterChatScene } from '../models/CharacterChatScene';
import { fallbackTitle, planSplit, revisionFilter, VISIBLE_MESSAGE_FILTER } from '../utils/sceneRules';

export class SceneSplitError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409, readonly code: string) {
    super(message);
  }
}

/** Divisione di una scena chiusa, dal gestionale: i messaggi scelti passano a una scena nuova. */
export class SceneSplitService {
  static async list(options: { page: number; pageSize: number; search?: string }) {
    const filter: Record<string, unknown> = { status: 'closed' };
    if (options.search) filter.locationName = { $regex: options.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const [scenes, total] = await Promise.all([
      ChatScene.find(filter).sort({ startedAt: -1 }).skip((options.page - 1) * options.pageSize).limit(options.pageSize).lean(),
      ChatScene.countDocuments(filter),
    ]);
    const ids = scenes.map((s) => String(s._id));
    const counts = await Chat.aggregate<{ _id: string; count: number }>([
      { $match: { chatSceneId: { $in: ids }, ...VISIBLE_MESSAGE_FILTER } },
      { $group: { _id: '$chatSceneId', count: { $sum: 1 } } },
    ]);
    const countById = new Map(counts.map((c) => [c._id, c.count]));
    const names = await SceneSplitService.characterNames(scenes.flatMap((s) => s.participantCharacterIds));
    return {
      total,
      list: scenes.map((s) => ({
        _id: String(s._id),
        locationName: s.locationName ?? '',
        startedAt: s.startedAt,
        closedAt: s.closedAt,
        messageCount: countById.get(String(s._id)) ?? 0,
        participants: s.participantCharacterIds.map((id: string) => names.get(id) ?? 'Personaggio eliminato'),
        hasSummary: !!s.summaryText,
      })),
    };
  }

  static async detail(sceneId: string) {
    const scene = await ChatScene.findById(sceneId).lean();
    if (!scene) throw new SceneSplitError('Scena non trovata', 404, 'SCENE_NOT_FOUND');
    const messages = await Chat.find({ chatSceneId: { $eq: sceneId }, ...VISIBLE_MESSAGE_FILTER })
      .sort({ timestamp: 1 })
      .select('characterName content timestamp position')
      .lean();
    return {
      _id: String(scene._id),
      locationName: scene.locationName ?? '',
      status: scene.status,
      startedAt: scene.startedAt,
      closedAt: scene.closedAt,
      summaryTitle: scene.summaryTitle ?? null,
      summaryText: scene.summaryText ?? null,
      messages: messages.map((m) => ({ _id: String(m._id), characterName: m.characterName, content: m.content, timestamp: m.timestamp, position: m.position ?? null })),
    };
  }

  static async split(sceneId: string, messageIds: string[]) {
    const scene = await ChatScene.findById(sceneId).lean();
    if (!scene) throw new SceneSplitError('Scena non trovata', 404, 'SCENE_NOT_FOUND');
    if (scene.status !== 'closed') throw new SceneSplitError('Si dividono solo le scene chiuse', 409, 'SCENE_OPEN');

    const messages = await Chat.find({ chatSceneId: { $eq: sceneId }, ...VISIBLE_MESSAGE_FILTER })
      .select('characterId timestamp')
      .lean();
    const selected = new Set(messageIds);
    const moving = messages.filter((m) => selected.has(String(m._id)));
    const staying = messages.filter((m) => !selected.has(String(m._id)));
    if (moving.length !== selected.size) throw new SceneSplitError('Alcuni messaggi non appartengono a questa scena: ricarica la pagina', 409, 'SCENE_CHANGED');
    if (moving.length === 0 || staying.length === 0) throw new SceneSplitError('In entrambe le scene deve restare almeno un messaggio', 400, 'INVALID_SPLIT');

    // La revisione cresce per prima: chiude la porta a un'altra divisione e a un riassunto in volo.
    const claimed = await ChatScene.findOneAndUpdate(
      { _id: sceneId, status: 'closed', revision: revisionFilter(scene.revision) },
      { $inc: { revision: 1 }, $unset: { summaryTitle: 1, summaryText: 1, summaryGeneratedAt: 1, summaryLockUntil: 1, summaryFailedAt: 1 } },
      { new: true }
    ).lean();
    if (!claimed) throw new SceneSplitError('La scena è appena cambiata: ricarica la pagina', 409, 'SCENE_CHANGED');

    const bounds = (list: typeof messages) => {
      const times = list.map((m) => m.timestamp.getTime());
      return { startedAt: new Date(Math.min(...times)), lastActivityAt: new Date(Math.max(...times)) };
    };
    const participants = (list: typeof messages) => [...new Set(list.map((m) => m.characterId))];
    const closedAt = scene.closedAt ?? new Date();

    const created = await ChatScene.create({
      locationId: scene.locationId, locationName: scene.locationName, status: 'closed', closedAt,
      participantCharacterIds: participants(moving), ...bounds(moving),
    });
    const newSceneId = String(created._id);

    // updateMany non passa dagli hook di specchio di Chat: la copia «live» si aggiorna a mano, senza
    // upsert (che farebbe ricomparire in gioco messaggi già scaduti).
    const move = { _id: { $in: moving.map((m) => m._id) }, chatSceneId: sceneId };
    // Anche i messaggi nascosti o cancellati restano sulla scena originale.
    await Chat.updateMany(move, { $set: { chatSceneId: newSceneId } });
    await ChatBackup.updateMany(move, { $set: { chatSceneId: newSceneId } });
    await ChatScene.updateOne({ _id: sceneId }, { $set: { participantCharacterIds: participants(staying), ...bounds(staying) } });

    const copies = await CharacterChatScene.find({ sourceSceneId: sceneId }).lean();
    const actions = planSplit(
      copies.map((c) => ({ ...c, _id: String(c._id) })),
      participants(staying),
      participants(moving),
    );
    const blank = { title: fallbackTitle(scene.locationName), summary: '' };
    const newBounds = bounds(moving);
    for (const action of actions) {
      if (action.type === 'reset') {
        await CharacterChatScene.updateOne({ _id: action.copyId, editedAt: null }, { $set: { ...blank, startedAt: bounds(staying).startedAt }, $unset: { summaryGeneratedAt: 1 } });
      } else if (action.type === 'move') {
        await CharacterChatScene.updateOne(
          { _id: action.copyId },
          { $set: { sourceSceneId: newSceneId, startedAt: newBounds.startedAt, ...(action.reset ? blank : {}) }, ...(action.reset ? { $unset: { summaryGeneratedAt: 1 } } : {}) },
        );
      } else {
        const target = action.scene === 'new' ? { sourceSceneId: newSceneId, startedAt: newBounds.startedAt } : { sourceSceneId: sceneId, startedAt: bounds(staying).startedAt };
        await CharacterChatScene.create({ characterId: action.characterId, locationId: scene.locationId, locationName: scene.locationName, closedAt, ...blank, ...target });
      }
    }

    logger.info('[ChatScene] Scena divisa', { sceneId, newSceneId, moved: moving.length });
    return { sceneId, newSceneId, moved: moving.length };
  }

  private static async characterNames(ids: string[]): Promise<Map<string, string>> {
    const characters = await Character.find({ _id: { $in: [...new Set(ids)] } }).select('name surname').lean();
    return new Map(characters.map((c) => [String(c._id), [c.name, c.surname].filter(Boolean).join(' ')]));
  }
}
