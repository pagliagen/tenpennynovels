import { HydratedDocument } from 'mongoose';
import { Chat } from '@core/chat/models/Chat';
import { ChatScene, type IChatScene } from '../models/ChatScene';
import { CharacterChatScene } from '../models/CharacterChatScene';
import { logger } from '@modules/game/logger';
import { fallbackTitle, SCENE_TIMEOUT_MS, VISIBLE_MESSAGE_FILTER } from '../utils/sceneRules';

/**
 * Raggruppa la chat "standard" di una location in scene. Una sola scena aperta
 * per location: ogni messaggio vi entra, e si chiude dopo SCENE_TIMEOUT_MS di
 * silenzio (cron `closeStaleScenes`). Nessuna AI qui: il vecchio classificatore
 * «continua / indipendente» chiudeva la scena altrui a ogni dubbio o errore.
 * Giocate intrecciate le divide un moderatore (SceneSplitService).
 *
 * `ChatScene.participantCharacterIds` NON viene mantenuto incrementalmente:
 * alla chiusura si deriva dai messaggi taggati (Chat.chatSceneId), unica fonte
 * di verità.
 *
 * Alla chiusura `ChatScene` fa da "ancora" per le copie personali
 * (`CharacterChatScene`, una per partecipante), con titolo di ripiego e
 * riassunto vuoto: il riassunto AI nasce solo quando qualcuno apre la giocata
 * (SceneSummaryService).
 */

interface HandleStandardMessageInput {
  chatMessageId: string;
  locationId: string;
  locationName?: string;
  characterId: string;
  characterName: string;
  content: string;
  timestamp: Date;
}

export class ChatSceneService {
  /**
   * Chiamata fire-and-forget da ChatController dopo il salvataggio di ogni
   * azione "standard". Non deve mai ritardare la risposta HTTP o il
   * broadcast WebSocket del messaggio: eventuali errori restano interni.
   */
  static async handleStandardMessage(input: HandleStandardMessageInput): Promise<void> {
    const { chatMessageId, locationId, locationName, characterId, characterName, content, timestamp } = input;

    let openScene = await ChatScene.findOne({ locationId: { $eq: locationId }, status: 'open' });

    // Il cron gira ogni 5 minuti: una scena già scaduta non deve accogliere il messaggio.
    if (openScene && timestamp.getTime() - openScene.lastActivityAt.getTime() > SCENE_TIMEOUT_MS) {
      await ChatSceneService.closeScene(openScene);
      openScene = null;
    }

    if (openScene) {
      openScene.lastActivityAt = timestamp;
      await openScene.save();
    } else {
      openScene = await ChatSceneService.openScene(locationId, locationName, timestamp);
    }

    await ChatSceneService.tagMessage(chatMessageId, openScene._id.toString());
  }

  private static async openScene(
    locationId: string,
    locationName: string | undefined,
    timestamp: Date
  ): Promise<HydratedDocument<IChatScene>> {
    return ChatScene.create({
      locationId,
      locationName,
      startedAt: timestamp,
      lastActivityAt: timestamp,
      status: 'open'
    });
  }

  /**
   * Chiude una scena "popolandola" (deriva i partecipanti dai messaggi reali,
   * Chat.chatSceneId) e la "forka" in una copia personale per ciascun
   * partecipante (CharacterChatScene), con titolo di default e riassunto
   * vuoto da compilare in seguito.
   *
   * La claim iniziale (findOneAndUpdate su status:'open') è atomica: chiude
   * il cron (closeStaleScenes) e la chiusura immediata per indipendenza
   * narrativa possono capitare sulla stessa scena in corse concorrenti. Senza
   * questa guardia, il secondo caller rifarebbe la fork e duplicherebbe le
   * copie personali per ogni partecipante.
   */
  private static async closeScene(scene: HydratedDocument<IChatScene>): Promise<void> {
    const claimed = await ChatScene.findOneAndUpdate(
      { _id: scene._id, status: { $eq: 'open' } },
      { $set: { status: 'closed', closedAt: new Date() } },
      { new: true }
    );
    if (!claimed) return; // già chiusa da un altro caller concorrente

    const participantCharacterIds = await Chat.distinct('characterId', {
      chatSceneId: claimed._id.toString(),
      ...VISIBLE_MESSAGE_FILTER
    });
    claimed.participantCharacterIds = participantCharacterIds;
    await claimed.save();

    if (participantCharacterIds.length === 0) return;

    await CharacterChatScene.insertMany(
      participantCharacterIds.map((characterId) => ({
        characterId,
        sourceSceneId: claimed._id.toString(),
        locationId: claimed.locationId,
        locationName: claimed.locationName,
        title: fallbackTitle(claimed.locationName),
        startedAt: claimed.startedAt,
        closedAt: claimed.closedAt as Date
      }))
    );
  }

  private static async tagMessage(chatMessageId: string, chatSceneId: string): Promise<void> {
    // { new: true }: senza, l'hook post('findOneAndUpdate') di Chat.ts riceve
    // il documento PRE-update e specchia su ChatBackup il chatSceneId vecchio,
    // disallineando le due tabelle (vedi Chat.ts:571-619).
    await Chat.findByIdAndUpdate(chatMessageId, { chatSceneId }, { new: true });
  }

  /**
   * Chiamata dal cron ogni 5 minuti: chiude le scene ferme da troppo tempo
   * (nessun personaggio nuovo le ha mai chiuse per indipendenza narrativa).
   * Ritorna il numero di scene chiuse.
   */
  static async closeStaleScenes(): Promise<number> {
    const cutoff = new Date(Date.now() - SCENE_TIMEOUT_MS);
    const staleScenes = await ChatScene.find({ status: 'open', lastActivityAt: { $lt: cutoff } });

    for (const scene of staleScenes) {
      await ChatSceneService.closeScene(scene);
    }

    if (staleScenes.length > 0) {
      logger.info(`[ChatScene] Closed ${staleScenes.length} stale scene(s)`);
    }
    return staleScenes.length;
  }

  static async getScenesForCharacter(characterId: string) {
    return CharacterChatScene.find({ characterId: { $eq: characterId } })
      .sort({ startedAt: -1 })
      .lean();
  }

  /**
   * Ritorna null se la scena non esiste o non è del personaggio (il
   * controller traduce entrambi i casi in 404, senza distinguerli: non deve
   * rivelare l'esistenza di scene altrui). {_id, characterId} nella stessa
   * query fonde esistenza e proprietà in un solo round-trip.
   */
  static async getSceneTranscript(sceneId: string, characterId: string) {
    const scene = await CharacterChatScene.findOne({ _id: sceneId, characterId: { $eq: characterId } }).lean();
    if (!scene) return null;

    const messages = await Chat.find({ chatSceneId: { $eq: scene.sourceSceneId }, ...VISIBLE_MESSAGE_FILTER })
      .sort({ timestamp: 1 })
      .lean();

    const transcript = messages
      .map((m) => `[${new Date(m.timestamp).toLocaleString('it-IT')}] ${m.characterName}: ${m.content}`)
      .join('\n');

    return { scene, transcript, messageCount: messages.length };
  }

  /**
   * Aggiorna titolo/riassunto della copia personale. Se qualcosa cambia davvero, la copia diventa del
   * giocatore (`editedAt`) e l'AI non la riscrive più. Ritorna null se non esiste o non è del personaggio.
   */
  static async updateScene(sceneId: string, characterId: string, updates: { title?: string; summary?: string }) {
    const copy = await CharacterChatScene.findOne({ _id: sceneId, characterId: { $eq: characterId } });
    if (!copy) return null;

    const $set: Record<string, unknown> = {};
    if (updates.title !== undefined && updates.title !== copy.title) $set.title = updates.title;
    if (updates.summary !== undefined && updates.summary !== (copy.summary ?? '')) {
      $set.summary = updates.summary;
      $set.summaryEditedAt = new Date();
    }
    if (Object.keys($set).length === 0) return copy.toObject();

    return CharacterChatScene.findOneAndUpdate(
      { _id: sceneId, characterId: { $eq: characterId } },
      { $set: { ...$set, editedAt: new Date() } },
      { new: true }
    ).lean();
  }
}
