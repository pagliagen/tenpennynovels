import mongoose, { Schema, Document } from 'mongoose';
import { ON_GAME_CATEGORIES, type OnGameCategory } from '../constants/onGameCategories';

/**
 * OnGameMessage — un messaggio di una conversazione ON. I destinatari sono i
 * partecipanti del thread meno il mittente: nessun `recipientId`, nessun costo,
 * nessuna consegna differita.
 */
export interface IOnGameMessage extends Document {
  onGameThreadId: mongoose.Types.ObjectId;
  /** Copia della tipologia del thread, per filtrare e contare senza join */
  category: OnGameCategory;
  senderId: mongoose.Types.ObjectId;
  subject?: string;
  content: string;
  sentAt: Date;
  /** Consegna oggetto scritta dal sistema: `refId` = id del passaggio (idempotenza) */
  source?: { kind: 'transfer'; refId: string };
  /** Eliminato (nascosto a tutti, copia in MessageBackup) */
  deletedAt?: Date;
  moderationScore?: number;
  moderationLabel?: string;
  moderationModel?: string;
  moderationProcessedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OnGameMessageSchema = new Schema<IOnGameMessage>(
  {
    onGameThreadId: { type: Schema.Types.ObjectId, ref: 'OnGameThread', required: true },
    category: { type: String, required: true, enum: ON_GAME_CATEGORIES },
    senderId: { type: Schema.Types.ObjectId, ref: 'Character', required: true, index: true },
    subject: { type: String, trim: true, maxlength: 200 },
    content: { type: String, required: true, trim: true, maxlength: 10000 },
    sentAt: { type: Date, required: true, default: Date.now, index: true },
    source: {
      kind: { type: String, enum: ['transfer'] },
      refId: { type: String }
    },
    deletedAt: { type: Date },
    moderationScore: { type: Number, min: 0, max: 1 },
    moderationLabel: { type: String, enum: ['toxic', 'not-toxic'] },
    moderationModel: { type: String },
    moderationProcessedAt: { type: Date }
  },
  { timestamps: true, collection: 'ongame_messages' }
);

OnGameMessageSchema.index({ onGameThreadId: 1, sentAt: 1 });
// Un passaggio oggetto produce al più una consegna
OnGameMessageSchema.index(
  { 'source.refId': 1 },
  { unique: true, partialFilterExpression: { 'source.refId': { $type: 'string' } } }
);

export const OnGameMessage = mongoose.model<IOnGameMessage>('OnGameMessage', OnGameMessageSchema);
