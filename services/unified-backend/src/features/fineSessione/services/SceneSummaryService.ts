import { llm, AiGatewayError } from '@core/ai';
import { Chat } from '@core/chat/models/Chat';
import { Location } from '@core/location/models/Location';
import { logger } from '@modules/game/logger';
import { ChatScene } from '../models/ChatScene';
import { CharacterChatScene } from '../models/CharacterChatScene';
import {
  buildTranscript, canFillSummary, emptySummaryFilter, isCopyLocked, revisionFilter, SUMMARY_LOCK_MS, SUMMARY_RETRY_MS, unlockedCopyFilter, VISIBLE_MESSAGE_FILTER,
} from '../utils/sceneRules';

/**
 * `ready` il riassunto c'è; `locked` la copia è del giocatore; `pending` lo sta generando qualcun altro;
 * `private` luogo privato, niente AI; `unavailable` AI spenta o senza credito; `failed` tentativo andato male.
 * In tutti i casi diversi da `ready` il campo resta com'è e si può scrivere a mano.
 */
export type SummaryStatus = 'ready' | 'locked' | 'pending' | 'private' | 'unavailable' | 'failed';

/**
 * Riassunto in differita: parte quando un partecipante apre la propria giocata. Si genera una volta sola
 * per scena e si copia in tutte le copie personali non modificate.
 */
export class SceneSummaryService {
  /** Null se la copia non esiste o non è del personaggio. */
  static async request(copyId: string, characterId: string) {
    const copy = await CharacterChatScene.findOne({ _id: copyId, characterId: { $eq: characterId } }).lean();
    if (!copy) return null;
    const status = await SceneSummaryService.resolve(copy);
    const fresh = await CharacterChatScene.findById(copy._id).lean();
    return { status, scene: fresh ?? copy };
  }

  private static async resolve(copy: Parameters<typeof isCopyLocked>[0] & { sourceSceneId: string }): Promise<SummaryStatus> {
    if (copy.summaryGeneratedAt && copy.summary && !isCopyLocked(copy)) return 'ready';
    if (isCopyLocked(copy) && !canFillSummary(copy)) return 'locked';

    const scene = await ChatScene.findById(copy.sourceSceneId).lean();
    if (!scene || scene.status !== 'closed') return 'unavailable';

    const sceneId = String(scene._id);
    if (scene.summaryText && scene.summaryTitle) {
      await SceneSummaryService.fanOut(sceneId, scene.locationName, scene.summaryTitle, scene.summaryText);
      return 'ready';
    }

    // Fail-closed: se la location non si trova più non si sa se fosse privata.
    const location = await Location.findById(scene.locationId).select('settings.private').lean();
    if (!location || location.settings?.private) return 'private';
    if (!(await llm.isAvailable())) return 'unavailable';
    if (scene.summaryFailedAt && Date.now() - scene.summaryFailedAt.getTime() < SUMMARY_RETRY_MS) return 'failed';

    // Una sola generazione per volta: se due giocatori aprono insieme parte una chiamata.
    const claimed = await ChatScene.findOneAndUpdate(
      { _id: sceneId, revision: revisionFilter(scene.revision), $or: [{ summaryLockUntil: null }, { summaryLockUntil: { $lt: new Date() } }] },
      { $set: { summaryLockUntil: new Date(Date.now() + SUMMARY_LOCK_MS) } },
      { new: true }
    ).lean();
    if (!claimed) return 'pending';

    const unchanged = { _id: sceneId, revision: revisionFilter(scene.revision) };
    try {
      const messages = await Chat.find({ chatSceneId: { $eq: sceneId }, ...VISIBLE_MESSAGE_FILTER })
        .sort({ timestamp: 1 })
        .select('characterName content')
        .lean();
      if (messages.length === 0) {
        await ChatScene.updateOne(unchanged, { $unset: { summaryLockUntil: 1 } });
        return 'unavailable';
      }

      const { title, summary } = await llm.post<{ title: string; summary: string }>('/summarize/scene', {
        transcript: buildTranscript(messages),
        locationName: scene.locationName,
      });

      const saved = await ChatScene.findOneAndUpdate(
        unchanged,
        { $set: { summaryTitle: title, summaryText: summary, summaryGeneratedAt: new Date() }, $unset: { summaryLockUntil: 1, summaryFailedAt: 1 } },
        { new: true }
      ).lean();
      // Divisa mentre il modello lavorava: il testo racconta messaggi che non ci sono più.
      if (!saved) return 'pending';

      await SceneSummaryService.fanOut(sceneId, scene.locationName, title, summary);
      return 'ready';
    } catch (error: unknown) {
      const noCredit = error instanceof AiGatewayError && error.code === 'AI_NO_CREDIT';
      // Senza credito non si segna il fallimento: appena si ricarica, la prossima apertura riprova.
      await ChatScene.updateOne(unchanged, { $unset: { summaryLockUntil: 1 }, ...(noCredit ? {} : { $set: { summaryFailedAt: new Date() } }) });
      logger.warn('[ChatScene] Riassunto non generato', { sceneId, reason: error instanceof Error ? error.message : 'errore' });
      return noCredit ? 'unavailable' : 'failed';
    }
  }

  private static async fanOut(sceneId: string, locationName: string | undefined, title: string, summary: string): Promise<void> {
    await CharacterChatScene.updateMany(unlockedCopyFilter(sceneId, locationName), { $set: { title, summary, summaryGeneratedAt: new Date() } });
    await CharacterChatScene.updateMany(emptySummaryFilter(sceneId), { $set: { summary, summaryGeneratedAt: new Date() } });
  }
}
