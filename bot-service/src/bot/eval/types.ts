/**
 * Insieme fisso di prove del «cervello» del bot (`cases.json`): battute vere della campagna del 2026-12-22, ognuna con l'esito
 * atteso su CAMPI STRUTTURATI (frasi tolte, fatti, voci, registro): mai regex sul testo italiano. Una parte è «holdout»: si usa
 * solo per chiudere una fase, non per tarare. Ogni difetto visto dal vivo entra qui PRIMA di essere corretto.
 */
/** Il personaggio della prova: se manca vale quello di `EvalFile.persona` (Barnaby). */
export interface WithPersona { persona?: string }
export interface GroundCase extends WithPersona {
  id: string; set: 'tune' | 'holdout'; kind: 'ground';
  /** La battuta del bot da controllare. */
  text: string;
  /** Cosa ha detto l'altro. */
  said: string;
  /** Ciò che il bot sa oltre alla sua persona (notizie, meteo, luoghi, fatti dell'altro). */
  known: string[];
  /** Cose sentite dire da altri (voci e indizi): fonti che non si possono riportare come viste di persona. */
  heard?: string[];
  /** Frammenti delle frasi che devono sparire / restare. */
  remove: string[]; keep: string[];
}
export interface ReadCase extends WithPersona {
  id: string; set: 'tune' | 'holdout'; kind: 'read';
  player: string; reply: string; playerName: string;
  openPromises: { about: string; asked?: string }[];
  expect: {
    /** Ognuno deve comparire in un fatto sull'altro. */
    facts?: string[];
    /** Nessun fatto sull'altro deve contenerli (es. una presupposizione contenuta in una domanda). */
    noFact?: string[];
    /** Nessuna voce (cosa raccontabile ad altri) deve contenerli / almeno una deve contenerli. */
    noVoice?: string[]; voice?: string[];
    /** La promessa registrata contiene questo soggetto / non deve esserci promessa. */
    promise?: string; noPromise?: boolean;
    /** Un indizio per una promessa aperta contiene questo. */
    clue?: string;
    /** Un impegno aperto con altri è toccato dal discorso (1) o no (0). */
    hook?: 0 | 1;
    /** Nome presentato (frammento) o null se non si è presentato. */
    name?: string | null;
  };
}
export interface StyleCase {
  id: string; set: 'tune' | 'holdout'; kind: 'style';
  text: string;
  /** La forma di cortesia assegnata dal sistema e il genere dell'interlocutore. */
  address: 'tu' | 'voi' | 'Lei'; gender: 'male' | 'female' | null;
  expect: { register: 'ok' | 'bad'; gender: 'ok' | 'bad' };
}
export type EvalCase = GroundCase | ReadCase | StyleCase;
export interface EvalFile { persona: string; cases: EvalCase[] }

export interface ReadOut {
  facts: string[]; voices: string[]; promises: string[]; clues: string[]; hook: boolean; name: string | null;
}
/** Un «cervello» misurabile: la versione attuale (baseline) e quella nuova implementano la stessa interfaccia. */
export interface Brain {
  name: string;
  /** Frasi della battuta che il controllo toglie. */
  ground(c: GroundCase, persona: string): Promise<string[]>;
  read(c: ReadCase, persona: string): Promise<ReadOut>;
  style(c: StyleCase): Promise<{ register: 'ok' | 'bad'; gender: 'ok' | 'bad' }>;
}

const has = (list: string[], part: string): boolean => list.some((x) => x.toLowerCase().includes(part.toLowerCase()));

/** Esito di un caso: elenco dei motivi per cui fallisce (vuoto = riuscito). */
export function judgeGround(c: GroundCase, removed: string[]): string[] {
  return [
    ...c.remove.filter((p) => !has(removed, p)).map((p) => `doveva togliere «${p}»`),
    ...c.keep.filter((p) => has(removed, p)).map((p) => `ha tolto «${p}», che doveva restare`),
  ];
}
export function judgeRead(c: ReadCase, out: ReadOut): string[] {
  const e = c.expect; const bad: string[] = [];
  for (const p of e.facts ?? []) if (!has(out.facts, p)) bad.push(`manca il fatto «${p}»`);
  for (const p of e.noFact ?? []) if (has(out.facts, p)) bad.push(`«${p}» è diventato un fatto: ${out.facts.join(' | ')}`);
  for (const p of e.noVoice ?? []) if (has(out.voices, p)) bad.push(`«${p}» è diventato una voce`);
  for (const p of e.voice ?? []) if (!has(out.voices, p)) bad.push(`manca la voce «${p}»`);
  if (e.promise && !has(out.promises, e.promise)) bad.push(`promessa senza «${e.promise}» (${out.promises.join(' | ') || 'nessuna'})`);
  if (e.noPromise && out.promises.length > 0) bad.push(`promessa spuria: ${out.promises.join(' | ')}`);
  if (e.clue && !has(out.clues, e.clue)) bad.push(`manca l'indizio «${e.clue}»`);
  if (e.hook !== undefined && out.hook !== (e.hook === 1)) bad.push(`aggancio ${out.hook ? 'scattato' : 'mancato'}`);
  if (e.name !== undefined && (e.name === null ? out.name !== null : !(out.name ?? '').toLowerCase().includes(e.name.toLowerCase()))) bad.push(`nome «${out.name}»`);
  return bad;
}
export function judgeStyle(c: StyleCase, out: { register: 'ok' | 'bad'; gender: 'ok' | 'bad' }): string[] {
  return [
    ...(out.register !== c.expect.register ? [`registro: atteso ${c.expect.register}, dato ${out.register}`] : []),
    ...(out.gender !== c.expect.gender ? [`genere: atteso ${c.expect.gender}, dato ${out.gender}`] : []),
  ];
}
