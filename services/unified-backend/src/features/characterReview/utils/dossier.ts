/**
 * Dossier di un personaggio per il controllo di coerenza: SOLO testo e dati anagrafici.
 * Statistiche, punteggi delle abilità e budget non entrano mai: li controlla il codice, e un modello
 * sbaglia i confronti numerici.
 *
 * Ogni campo ha una chiave stabile (`FIELD_LABELS`): il modello deve indicarla, e il codice verifica che la
 * citazione compaia davvero in quel campo.
 */

export interface ReviewInput {
  name?: string;
  surname?: string;
  gender?: string;
  age?: number;
  birthDate?: string;
  birthPlace?: string;
  occupation?: string;
  /** Descrizione dell'occupazione dal catalogo (contesto, non testo del giocatore). */
  occupationDescription?: string;
  currentOccupation?: string;
  educationTitle?: string;
  maritalStatus?: string;
  criminalRecord?: string;
  illnesses?: string;
  pathologies?: string;
  physicalDescription?: string;
  publicDescription?: string;
  privateDescription?: string;
  background?: {
    briefHistory?: string;
    significantEvents?: string;
    importantRelationships?: string;
    personality?: string;
    ideology?: string;
    significantPlaces?: string;
    fearsAndPhobias?: string;
    secrets?: string;
    goalsAndMotivations?: string;
  };
}

export const FIELD_LABELS = {
  identity: 'Identità',
  birth: 'Nascita',
  occupation: 'Occupazione',
  education: 'Istruzione',
  family: 'Stato civile e precedenti',
  health: 'Salute',
  appearance: 'Aspetto e descrizioni',
  briefHistory: 'Storia in breve',
  significantEvents: 'Fatti salienti',
  importantRelationships: 'Relazioni importanti',
  personality: 'Personalità',
  ideology: 'Ideologia e credo',
  significantPlaces: 'Luoghi significativi',
  fearsAndPhobias: 'Paure e fobie',
  secrets: 'Segreti',
  goalsAndMotivations: 'Obiettivi e motivazioni',
} as const;

export type FieldKey = keyof typeof FIELD_LABELS;
export const FIELD_KEYS = Object.keys(FIELD_LABELS) as FieldKey[];

export interface Dossier {
  /** Testo di ogni campo non vuoto, nella forma in cui lo legge il modello. */
  fields: Partial<Record<FieldKey, string>>;
  /** Il dossier completo, numerato per campo, da mettere nel prompt. */
  text: string;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.replace(/[ \t]+/g, ' ').trim() : '');
const joinLines = (pairs: Array<[string, unknown]>): string =>
  pairs.map(([label, value]) => [label, typeof value === 'number' ? String(value) : clean(value)] as const)
    .filter(([, value]) => value !== '')
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n');

/** Anno da una data `gg/mm/aaaa` (o `aaaa`); `null` se illeggibile. */
export function birthYearOf(birthDate: string | undefined): number | null {
  const m = clean(birthDate).match(/(\d{4})\s*$/);
  return m?.[1] ? Number(m[1]) : null;
}

/**
 * `gameYear` serve a mostrare al modello l'anno di nascita senza fargli fare conti: età e data di nascita non
 * vanno mai insieme nel prompt (un modello sbaglia l'aritmetica e segnala schede sane); le confronta `deterministicNotes`.
 */
export function buildDossier(input: ReviewInput): Dossier {
  const bg = input.background ?? {};
  const fields: Partial<Record<FieldKey, string>> = {
    identity: joinLines([['Nome', [clean(input.name), clean(input.surname)].filter(Boolean).join(' ')], ['Genere', input.gender]]),
    birth: joinLines([['Anno di nascita', birthYearOf(input.birthDate) ?? undefined], ['Luogo di nascita', input.birthPlace]]),
    occupation: joinLines([['Occupazione', input.occupation], ['Descrizione dell\'occupazione', input.occupationDescription], ['Occupazione attuale', input.currentOccupation]]),
    education: joinLines([['Titolo di studio', input.educationTitle]]),
    family: joinLines([['Stato civile', input.maritalStatus], ['Fedina penale', input.criminalRecord]]),
    health: joinLines([['Patologie', input.illnesses], ['Patologie psicologiche o fisiche', input.pathologies]]),
    appearance: joinLines([['Aspetto fisico', input.physicalDescription], ['Descrizione pubblica', input.publicDescription], ['Biografia privata', input.privateDescription]]),
    briefHistory: clean(bg.briefHistory),
    significantEvents: clean(bg.significantEvents),
    importantRelationships: clean(bg.importantRelationships),
    personality: clean(bg.personality),
    ideology: clean(bg.ideology),
    significantPlaces: clean(bg.significantPlaces),
    fearsAndPhobias: clean(bg.fearsAndPhobias),
    secrets: clean(bg.secrets),
    goalsAndMotivations: clean(bg.goalsAndMotivations),
  };
  for (const key of FIELD_KEYS) if (!fields[key]) delete fields[key];
  const text = FIELD_KEYS.filter((k) => fields[k]).map((k) => `### ${k} (${FIELD_LABELS[k]})\n${fields[k]}`).join('\n\n');
  return { fields, text };
}

export interface DeterministicNote {
  code: 'age-mismatch' | 'birth-unreadable' | 'sparse-background';
  message: string;
}

/** Quanto testo di background ci aspettiamo come minimo: sotto, la scheda è scarna e lo staff deve saperlo (decide il codice, non il modello). */
export const SPARSE_BACKGROUND_CHARS = 250;

/** Controlli sicuri che non passano dal modello: età e data di nascita, scheda scarna. */
export function deterministicNotes(input: ReviewInput, gameYear: number): DeterministicNote[] {
  const notes: DeterministicNote[] = [];
  if (typeof input.age === 'number' && input.birthDate) {
    const year = birthYearOf(input.birthDate);
    if (year === null) notes.push({ code: 'birth-unreadable', message: `La data di nascita «${clean(input.birthDate)}» non è leggibile.` });
    else if (Math.abs(gameYear - year - input.age) > 1) {
      notes.push({ code: 'age-mismatch', message: `Età dichiarata ${input.age}, ma nata/o nel ${year} nel ${gameYear} ha circa ${gameYear - year} anni.` });
    }
  }
  const bg = input.background ?? {};
  const chars = Object.values(bg).reduce<number>((n, v) => n + clean(v).length, 0);
  if (chars < SPARSE_BACKGROUND_CHARS) notes.push({ code: 'sparse-background', message: `Il background è molto scarno (${chars} caratteri in tutto).` });
  return notes;
}
