import { Schema, model, models, type Model } from 'mongoose';
import type { DeterministicNote } from '../utils/dossier';
import type { Finding } from '../utils/findings';

/**
 * Ultima analisi AI di un personaggio: una per personaggio (si riscrive). Sta in una collection della feature, non
 * su `Character`: il personaggio non la vede, nessun DTO la può far uscire per sbaglio, e salvarla non fa scattare
 * gli hook del personaggio. È un appunto per lo staff, non un dato di gioco.
 */
export interface ICharacterAiReview {
  characterId: string;
  model: string;
  /** `submittedAt` del personaggio al momento dell'analisi: se cambia (rimandato e reinviato) l'analisi è vecchia. */
  submittedAt: Date | null;
  findings: Finding[];
  notes: DeterministicNote[];
  /** Rilievi scartati dal codice (citazione non trovata nella scheda). */
  dropped: number;
  ms: number;
  createdAt: Date;
}

const schema = new Schema<ICharacterAiReview>({
  characterId: { type: String, required: true, unique: true, index: true },
  model: { type: String, required: true },
  submittedAt: { type: Date, default: null },
  findings: { type: Schema.Types.Mixed, default: [] },
  notes: { type: Schema.Types.Mixed, default: [] },
  dropped: { type: Number, default: 0 },
  ms: { type: Number, default: 0 },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'character_ai_reviews' });

export const CharacterAiReview: Model<ICharacterAiReview> = (models.CharacterAiReview as Model<ICharacterAiReview>) || model<ICharacterAiReview>('CharacterAiReview', schema);
