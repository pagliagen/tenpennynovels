/** Analisi AI di un personaggio in attesa (`/admin/character-review/:id`): spunti di verifica, mai un verdetto. */

export type AiReviewSeverity = 'alta' | 'media' | 'bassa';

export interface AiReviewFinding {
  category: string;
  severity: AiReviewSeverity;
  /** Chiave del campo della scheda (`briefHistory`, `occupation`…). */
  field: string;
  /** Parole esatte della scheda, verificate dal server. */
  quote: string;
  observation: string;
  /** Cosa chiedere al giocatore o controllare. */
  question: string;
}

export interface AiReview {
  model: string;
  createdAt: string;
  findings: AiReviewFinding[];
  /** Controlli del codice (età/data di nascita, scheda scarna). */
  notes: Array<{ code: string; message: string }>;
  dropped: number;
  ms: number;
  /** Il personaggio è stato reinviato dopo l'analisi. */
  stale: boolean;
}
