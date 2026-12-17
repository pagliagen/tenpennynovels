import mongoose, { Schema, Document } from 'mongoose';
import { ON_GAME_CATEGORIES, type OnGameCategory } from '../constants/onGameCategories';

/**
 * OnGameThread — conversazione della Posta ON (in-character).
 *
 * Una per coppia e tipologia (posta, telefonata, oggetto, `pairKey`) oppure, per
 * `evento`, una per evento con titolo e fino a 8 partecipanti. Nessun costo, nessun ritardo.
 */
export interface IOnGameThread extends Document {
  category: OnGameCategory;
  participants: mongoose.Types.ObjectId[];
  /** Solo per le tipologie a coppia: `idMinore:idMaggiore`. Assente negli eventi. */
  pairKey?: string;
  /** Solo eventi */
  title?: string;
  createdBy?: mongoose.Types.ObjectId;
  lastMessageAt: Date;
  lastMessagePreview: string;
  unreadCount: Map<string, number>;
  createdAt: Date;
  updatedAt: Date;
}

const OnGameThreadSchema = new Schema<IOnGameThread>(
  {
    category: { type: String, required: true, enum: ON_GAME_CATEGORIES },
    participants: {
      type: [Schema.Types.ObjectId],
      ref: 'Character',
      required: true,
      validate: {
        validator: (v: mongoose.Types.ObjectId[]) => v.length >= 2,
        message: 'Una conversazione ha almeno 2 partecipanti'
      }
    },
    pairKey: { type: String },
    title: { type: String, trim: true, maxlength: 100 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Character' },
    lastMessageAt: { type: Date, required: true, default: Date.now },
    lastMessagePreview: { type: String, default: '', trim: true, maxlength: 500 },
    unreadCount: { type: Map, of: Number, default: () => new Map() }
  },
  { timestamps: true, collection: 'ongame_threads' }
);

// Una sola conversazione per coppia e tipologia (gli eventi non hanno pairKey)
OnGameThreadSchema.index(
  { category: 1, pairKey: 1 },
  { unique: true, partialFilterExpression: { pairKey: { $type: 'string' } } }
);
OnGameThreadSchema.index({ participants: 1, lastMessageAt: -1 });

export const OnGameThread = mongoose.model<IOnGameThread>('OnGameThread', OnGameThreadSchema);
