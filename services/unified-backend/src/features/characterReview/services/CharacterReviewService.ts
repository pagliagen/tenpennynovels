import { llm, AiGatewayError } from '@core/ai';
import { Character } from '@core/character/models/Character';
import { Occupation } from '@features/occupazioni/api';
import { gameYearOf } from '@shared/utils/gameYear';
import { CharacterAiReview } from '../models/CharacterAiReview';
import { buildDossier, deterministicNotes, type ReviewInput } from '../utils/dossier';
import { parseReview, type Finding } from '../utils/findings';
import { buildReviewPrompt, REVIEW_SCHEMA } from '../utils/prompts';

export class CharacterNotFoundError extends Error {}
/** L'analisi serve a chi deve decidere: un personaggio in bozza o già approvato non è in coda. */
export class CharacterNotPendingError extends Error {}

export interface StoredReview {
  model: string;
  createdAt: string;
  findings: Finding[];
  notes: Array<{ code: string; message: string }>;
  dropped: number;
  ms: number;
  /** Il personaggio è stato reinviato dopo l'analisi: i rilievi possono non valere più. */
  stale: boolean;
}

/** Il modello lo decide il worker (`config.characterReview.model`): qui non si sceglie mai. */
const REPORTED_MODEL_FALLBACK = 'sconosciuto';

interface CharacterRow extends Omit<ReviewInput, 'occupation'> {
  playerStatus?: string;
  submittedAt?: Date;
  occupation?: unknown;
}

async function loadInput(characterId: string): Promise<{ input: ReviewInput; submittedAt: Date | null; status: string } | null> {
  const c = await Character.findById(characterId).lean<CharacterRow | null>();
  if (!c) return null;
  const occupation = c.occupation ? await Occupation.findById(c.occupation).select('name description').lean<{ name?: string; description?: string } | null>() : null;
  const input: ReviewInput = {
    name: c.name, surname: c.surname, gender: c.gender, age: c.age, birthDate: c.birthDate, birthPlace: c.birthPlace,
    occupation: occupation?.name, occupationDescription: occupation?.description?.slice(0, 500),
    currentOccupation: c.currentOccupation, educationTitle: c.educationTitle, maritalStatus: c.maritalStatus,
    criminalRecord: c.criminalRecord, illnesses: c.illnesses, pathologies: c.pathologies,
    physicalDescription: c.physicalDescription, publicDescription: c.publicDescription, privateDescription: c.privateDescription,
    background: c.background,
  };
  return { input, submittedAt: c.submittedAt ?? null, status: c.playerStatus ?? '' };
}

function toStored(doc: { model: string; createdAt: Date; findings: Finding[]; notes: Array<{ code: string; message: string }>; dropped: number; ms: number; submittedAt: Date | null }, currentSubmittedAt: Date | null): StoredReview {
  return {
    model: doc.model, createdAt: doc.createdAt.toISOString(), findings: doc.findings, notes: doc.notes, dropped: doc.dropped, ms: doc.ms,
    stale: (doc.submittedAt?.getTime() ?? 0) !== (currentSubmittedAt?.getTime() ?? 0),
  };
}

/** L'ultima analisi salvata, o `null`. Non chiama il modello. */
export async function getStoredReview(characterId: string): Promise<StoredReview | null> {
  const doc = await CharacterAiReview.findOne({ characterId }).lean();
  if (!doc) return null;
  const c = await Character.findById(characterId).select('submittedAt').lean<{ submittedAt?: Date } | null>();
  return toStored(doc, c?.submittedAt ?? null);
}

/**
 * Analizza la scheda con il modello e SALVA l'analisi (non tocca il personaggio). Spunti di verifica per lo staff, mai un verdetto.
 * Il modello vede solo testo; età, date e scheda scarna li controlla il codice. Un'analisi non valida lancia: non diventa «nessun rilievo».
 */
export async function reviewCharacter(characterId: string): Promise<StoredReview> {
  const loaded = await loadInput(characterId);
  if (!loaded) throw new CharacterNotFoundError('Personaggio non trovato');
  if (loaded.status !== 'pending') throw new CharacterNotPendingError('Il personaggio non è in attesa di approvazione');

  const gameYear = gameYearOf();
  const dossier = buildDossier(loaded.input);
  const { system, user } = buildReviewPrompt(dossier, gameYear);
  const result = await llm.post<{ json?: unknown; ms: number; model?: string }>('/review/character', {
    system, user, schema: REVIEW_SCHEMA,
  });
  const parsed = parseReview(result.json, dossier);
  if (!parsed) throw new AiGatewayError('Risposta del servizio AI non valida.', 502);

  const saved = await CharacterAiReview.findOneAndUpdate(
    { characterId },
    { $set: {
      model: result.model ?? REPORTED_MODEL_FALLBACK, submittedAt: loaded.submittedAt, findings: parsed.findings,
      notes: deterministicNotes(loaded.input, gameYear), dropped: parsed.dropped, ms: result.ms, createdAt: new Date(),
    } },
    { upsert: true, returnDocument: 'after', lean: true },
  );
  if (!saved) throw new AiGatewayError('Analisi non salvata.', 500);
  return toStored(saved, loaded.submittedAt);
}
