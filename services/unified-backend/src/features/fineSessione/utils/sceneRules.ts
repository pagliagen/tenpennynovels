/** Regole delle scene, senza database: testabili da sole. */

export const SCENE_TIMEOUT_MS = 60 * 60 * 1000;
/** Quanto trascritto va al modello: oltre, si tengono inizio e fine (il tetto limita anche la spesa). */
export const MAX_TRANSCRIPT_CHARS = 40_000;
/** Dopo un tentativo fallito si aspetta, per non ripetere la chiamata a ogni apertura. */
export const SUMMARY_RETRY_MS = 10 * 60 * 1000;
/** Quanto una generazione tiene impegnata la scena (più del timeout della chiamata). */
export const SUMMARY_LOCK_MS = 60 * 1000;

/** I messaggi che esistono per i giocatori: niente cancellati, nascosti o riservati. */
export const VISIBLE_MESSAGE_FILTER = {
  isHidden: { $ne: true },
  deletedAt: null,
  visibility: { $nin: ['whisper', 'master_only'] },
} as const;

export function fallbackTitle(locationName?: string): string {
  return `Giocata a ${locationName || 'location sconosciuta'}`;
}

export interface CopyState {
  title: string;
  summary?: string | null | undefined;
  locationName?: string | null | undefined;
  summaryGeneratedAt?: Date | null | undefined;
  editedAt?: Date | null | undefined;
  summaryEditedAt?: Date | null | undefined;
}

/**
 * Una copia personale è «del giocatore» (l'AI non la tocca) se l'ha modificata. Le copie nate prima di
 * `editedAt` che hanno già un testo non scritto da questa AI si considerano modificate.
 */
export function isCopyLocked(copy: CopyState): boolean {
  if (copy.editedAt) return true;
  if (copy.summaryGeneratedAt) return false;
  return !!copy.summary?.trim() || copy.title !== fallbackTitle(copy.locationName ?? undefined);
}

/**
 * Chi ha cambiato solo il titolo ha una copia sua, ma il riassunto vuoto si può ancora riempire:
 * il titolo non si tocca. Se è stato il giocatore a svuotarlo, resta vuoto.
 */
export function canFillSummary(copy: CopyState): boolean {
  return !copy.summaryEditedAt && !copy.summary?.trim();
}

/** `canFillSummary` come filtro */
export function emptySummaryFilter(sourceSceneId: string): Record<string, unknown> {
  return { sourceSceneId, summaryEditedAt: null, summary: { $in: [null, ''] } };
}

/** La stessa regola come filtro: va nella stessa scrittura, così non si sovrascrive chi salva nel frattempo. */
export function unlockedCopyFilter(sourceSceneId: string, locationName?: string): Record<string, unknown> {
  return {
    sourceSceneId,
    editedAt: null,
    $or: [{ summaryGeneratedAt: { $ne: null } }, { summary: { $in: [null, ''] }, title: fallbackTitle(locationName) }],
  };
}

/** Filtro sulla revisione: le scene scritte prima non hanno il campo. */
export function revisionFilter(revision: number | undefined): unknown {
  return revision ? revision : { $in: [0, null] };
}

export function buildTranscript(messages: { characterName: string; content: string }[], maxChars = MAX_TRANSCRIPT_CHARS): string {
  const full = messages.map((m) => `${m.characterName}: ${m.content}`).join('\n');
  if (full.length <= maxChars) return full;
  const half = Math.floor(maxChars / 2);
  return `${full.slice(0, half)}\n[… parte centrale omessa …]\n${full.slice(-half)}`;
}

export interface SplitCopy extends CopyState {
  _id: string;
  characterId: string;
}

export type SplitAction =
  /** La copia resta sulla scena originale e torna da generare. */
  | { type: 'reset'; copyId: string; characterId: string }
  /** La copia passa alla scena nuova; `reset` = va rigenerata. */
  | { type: 'move'; copyId: string; characterId: string; reset: boolean }
  | { type: 'create'; characterId: string; scene: 'original' | 'new' };

/**
 * Cosa succede alle copie personali quando una scena si divide. Le copie modificate dal giocatore non
 * si riscrivono mai: restano dove sono, o seguono il personaggio se compare solo nella scena nuova.
 */
export function planSplit(copies: SplitCopy[], inOriginal: string[], inNew: string[]): SplitAction[] {
  const byCharacter = new Map(copies.map((c) => [c.characterId, c]));
  const actions: SplitAction[] = [];
  for (const characterId of new Set([...inOriginal, ...inNew, ...byCharacter.keys()])) {
    const copy = byCharacter.get(characterId);
    const stays = inOriginal.includes(characterId);
    const leaves = inNew.includes(characterId);
    if (!copy) {
      if (stays) actions.push({ type: 'create', characterId, scene: 'original' });
      if (leaves) actions.push({ type: 'create', characterId, scene: 'new' });
      continue;
    }
    if (leaves && !stays) {
      actions.push({ type: 'move', copyId: copy._id, characterId, reset: !isCopyLocked(copy) });
      continue;
    }
    if (!isCopyLocked(copy)) actions.push({ type: 'reset', copyId: copy._id, characterId });
    if (leaves) actions.push({ type: 'create', characterId, scene: 'new' });
  }
  return actions;
}
