import { cosine } from '../shared/embed';
import type { LoreSection } from './types';

/**
 * Soglia sul coseno per dire «i documenti coprono la domanda».
 *
 * Misurata il 2026-12-19 con `bge-m3` su 20 domande pertinenti e 20 fuori tema (`eval/lore-questions.json`, `npm run lore:eval`),
 * 40 sezioni di lore: le pertinenti stanno tra 0.412 e 0.678, le fuori tema tra 0.311 e 0.482. I gruppi SI SOVRAPPONGONO:
 * nessuna soglia li separa. A 0.50 si perdono 2 pertinenti su 20 («le leggende sul Tamigi» 0.412, «i progressi scientifici»
 * 0.493) e non ne entra nessuna fuori tema; a 0.45 se ne perde 1 ma ne entrano 4. Volutamente alta: l'errore da evitare è
 * far dire al bot qualcosa che i documenti non dicono.
 * LIMITI: scelta sulle stesse domande con cui è misurata (in-sample) e con un margine di 0.018 dalla prima fuori tema
 * («Come funziona Internet?» 0.482). Dipende dal modello e dai documenti: da rifare se cambiano.
 */
export const LORE_MIN_COSINE = 0.5;
const MAX_PASSAGES = 2;
/** Budget di testo totale: il prefill è il collo di bottiglia del modello. */
const MAX_TOTAL_CHARS = 900;
const MAX_PASSAGE_CHARS = 500;
const FETCH = 8;

export interface LorePassage { documentId: string; title: string; heading: string; text: string; vectorScore: number }
export interface BotLore { covered: boolean; passages: { title: string; heading: string; text: string; score: number }[] }

/** Taglia a una frase intera (mai a metà): una frase tagliata è peggio di una corta. */
export function clipToSentence(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const end = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  return end > max / 3 ? slice.slice(0, end + 1) : slice.slice(0, slice.lastIndexOf(' ')).trim() + '…';
}

/** Le sezioni più vicine alla domanda, per coseno, tutte in memoria (sono poche decine). */
export function rankLore(sections: readonly LoreSection[], queryVector: readonly number[], limit = FETCH): LorePassage[] {
  return sections
    .map((s) => ({ documentId: s.documentId, title: s.title, heading: s.heading, text: s.text, vectorScore: cosine(queryVector, s.embedding) }))
    .sort((a, b) => b.vectorScore - a.vectorScore)
    .slice(0, limit);
}

export function selectLore(ranked: readonly LorePassage[], minCosine = LORE_MIN_COSINE): BotLore {
  const sorted = [...ranked].sort((a, b) => b.vectorScore - a.vectorScore);
  if ((sorted[0]?.vectorScore ?? 0) < minCosine) return { covered: false, passages: [] };

  const seen = new Set<string>();
  const out: BotLore['passages'] = [];
  let used = 0;
  for (const p of sorted) {
    if (p.vectorScore < minCosine || seen.has(p.documentId)) continue;
    const text = clipToSentence(p.text, Math.min(MAX_PASSAGE_CHARS, MAX_TOTAL_CHARS - used));
    if (text.length < 20) break;
    seen.add(p.documentId);
    used += text.length;
    out.push({ title: p.title, heading: p.heading, text, score: Math.round(p.vectorScore * 100) / 100 });
    if (out.length === MAX_PASSAGES || used >= MAX_TOTAL_CHARS) break;
  }
  return { covered: out.length > 0, passages: out };
}
