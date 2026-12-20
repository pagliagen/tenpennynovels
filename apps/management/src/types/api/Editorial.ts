/** Rapporto di revisione di canone (`GET /admin/editorial/canon-check`). */

export type CanonSeverity = 'error' | 'warning' | 'info';

export type CanonTargetKind = 'location' | 'document' | 'subtype';

export interface CanonTarget {
  kind: CanonTargetKind;
  id: string;
  label: string;
  excerpt?: string;
  /** Il pezzo di `excerpt` da evidenziare. */
  highlight?: string;
}

export interface CanonFinding {
  code: string;
  severity: CanonSeverity;
  title: string;
  detail: string;
  targets: CanonTarget[];
}

export interface CanonReport {
  /** Anno in cui è ambientato il gioco, ricavato dai documenti; null se non ce n'è uno prevalente. */
  canonYear: number | null;
  findings: CanonFinding[];
  stats: { documents: number; subtypes: number; locations: number; findings: number };
}

export interface SeoGeneration {
  /** La descrizione salvata. */
  description: string;
  /** Quella che c'era prima (vuota se non c'era). */
  previous: string;
  attempts: number;
  ms: number;
}
