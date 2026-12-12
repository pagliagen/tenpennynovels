import mongoose, { Schema, model, Document } from 'mongoose';

/**
 * Archivio delle domande poste al Bibliotecario, con la risposta data e la
 * valutazione di chi gestisce i documenti (valida / non valida).
 *
 * Una voce per domanda normalizzata + sezione, non una riga per richiesta:
 * `askedCount` conta quante volte è stata fatta. Niente utente, personaggio
 * né IP (le domande sono testo libero scritto da persone).
 *
 * Una voce da valutare scade da sola dopo `PENDING_RETENTION_DAYS` senza
 * nuove richieste (indice TTL su `expiresAt`); una valutata non scade mai.
 */
export const QUESTION_ROUTES = ['direct', 'synthesis', 'not_covered', 'no_answer'] as const;
export type QuestionRoute = (typeof QUESTION_ROUTES)[number];

export const QUESTION_STATUSES = ['pending', 'valid', 'invalid'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

export interface IQuestionSource {
  heading: string;
  title: string;
  fullPath?: string;
}

/** Sezione di un documento pubblico collegata a mano alla domanda (titolo e link sono la copia di quando è stata scelta). */
export interface ILinkedSection {
  documentId: string;
  slug: string;
  title: string;
  heading: string;
  fullPath: string;
}

export const MAX_LINKED_SECTIONS = 5;

export interface ILibrarianQuestion extends Document {
  /** sha256(scope|normalized): chiave di raggruppamento (non è un uso di sicurezza). */
  key: string;
  question: string;
  normalized: string;
  /** Sezione del filtro ('' = Tutti). */
  scope: string;
  route: QuestionRoute;
  topCosine: number;
  /** Ultima risposta generata (per route `direct` e `no_answer` è vuota). */
  answer: string;
  aiModel?: string;
  sources: IQuestionSource[];
  askedCount: number;
  firstAskedAt: Date;
  lastAskedAt: Date;
  status: QuestionStatus;
  reviewedAt?: Date;
  reviewedBy?: string;
  /** Risposta giusta scritta a mano, quando quella generata non andava. */
  correctedAnswer?: string;
  /** Sezioni giuste per questa domanda: riferimenti della risposta o, senza risposta scritta, contesto per il modello. */
  linkedSections: ILinkedSection[];
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const SourceSchema = new Schema<IQuestionSource>({
  heading: { type: String, default: '' },
  title: { type: String, default: '' },
  fullPath: String,
}, { _id: false });

const LinkedSectionSchema = new Schema<ILinkedSection>({
  documentId: { type: String, required: true },
  slug: { type: String, required: true },
  title: { type: String, default: '' },
  heading: { type: String, default: '' },
  fullPath: { type: String, default: '' },
}, { _id: false });

const LibrarianQuestionSchema = new Schema<ILibrarianQuestion>({
  key: { type: String, required: true, unique: true },
  question: { type: String, required: true },
  normalized: { type: String, required: true },
  scope: { type: String, default: '' },
  route: { type: String, enum: QUESTION_ROUTES, required: true },
  topCosine: { type: Number, default: 0 },
  answer: { type: String, default: '' },
  aiModel: String,
  sources: { type: [SourceSchema], default: [] },
  askedCount: { type: Number, default: 1 },
  firstAskedAt: { type: Date, default: Date.now },
  lastAskedAt: { type: Date, default: Date.now },
  status: { type: String, enum: QUESTION_STATUSES, default: 'pending' },
  reviewedAt: Date,
  reviewedBy: String,
  correctedAnswer: String,
  linkedSections: { type: [LinkedSectionSchema], default: [] },
  expiresAt: Date,
}, {
  timestamps: true,
  collection: 'librarian_questions',
});

LibrarianQuestionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
LibrarianQuestionSchema.index({ status: 1, lastAskedAt: -1 });
LibrarianQuestionSchema.index({ route: 1, status: 1 });
LibrarianQuestionSchema.index({ askedCount: -1 });

export const LibrarianQuestion = mongoose.models.LibrarianQuestion ||
  model<ILibrarianQuestion>('LibrarianQuestion', LibrarianQuestionSchema);

export default LibrarianQuestion;
