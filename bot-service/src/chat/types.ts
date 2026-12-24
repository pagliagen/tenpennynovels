import type { BotConfig } from '../bot/config';
import type { PipelineOptions } from '../bot/responder';
import type { ReplyDebug } from '../bot/responder';

/** Un bot salvato: la scheda e quando è stata toccata. `_id` è anche l'id con cui il bot compare nelle conversazioni. */
export type BotDoc = BotConfig & { _id: string; createdAt: Date; updatedAt: Date };

export interface Conversation {
  _id: string;
  botId: string;
  botName: string;
  placeId: string;
  placeName: string;
  /** Chi parla col bot: una persona copiata, o un ospite con un nome libero. */
  playerId: string;
  playerName: string;
  isGuest: boolean;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
  /** Ultima battuta, per l'elenco. */
  lastText: string;
}

export interface ChatMessage {
  _id: string;
  conversationId: string;
  at: Date;
  role: 'player' | 'bot';
  characterId: string;
  characterName: string;
  content: string;
  /** Tag di posizione libero («Bancone»): il bot risponde con lo stesso. */
  position?: string;
  /** Solo per le battute del bot: come è stata prodotta. */
  debug?: ReplyDebug;
  /** Modello di chat usato (solo bot). */
  model?: string;
}

/** Impostazioni modificabili dal sito. `model` null = quello del `.env`. */
export interface Settings {
  _id: 'main';
  model: string | null;
  pipeline: PipelineOptions;
  /** false = niente chiamata a Open-Meteo. */
  weatherEnabled: boolean;
}
