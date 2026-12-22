import type { Llm } from '../../shared/ollama';
import { joinSentences, removeUnsupported, splitSentences, type Sentence } from './verify';

/** Quante volte si riscrive da capo una battuta bocciata, prima di rassegnarsi a tagliarla. */
const REWRITES = 2;

const list = (sentences: Sentence[]) => sentences.map((s, i) => `${i + 1}. ${s.action ? '(azione) ' : ''}${s.text}`);

/** Indici delle frasi rimaste che si reggevano su una frase tolta. Il modello indica, il codice cancella: non riscrive nulla. */
async function findOrphans(llm: Llm, kept: Sentence[], removed: string[]): Promise<Set<number>> {
  const system = [
    'Da un messaggio di gioco di ruolo sono state tolte alcune frasi. Trova fra le frasi RIMASTE quelle che ora non hanno senso perché si riferivano a una frase tolta (un «lui», un «per questo», un «tuttavia» senza più nulla a cui riferirsi, una risposta rimasta a metà).',
    'Produci SOLO un JSON {"orphans": [numeri]}. Nel dubbio, lista vuota.',
  ].join('\n');
  const user = ['[TOLTE]', ...removed.map((r) => `- ${r}`), '', '[RIMASTE]', ...list(kept)].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }],
      { type: 'object', properties: { orphans: { type: 'array', items: { type: 'integer' } } }, required: ['orphans'] },
      { temperature: 0, numPredict: 150 })) as { orphans?: unknown };
    const found = new Set((Array.isArray(raw.orphans) ? raw.orphans : []).map((n) => Number(n) - 1).filter((i) => i >= 0 && i < kept.length));
    // Se vorrebbe togliere quasi tutto non sta facendo il suo lavoro: si ignora.
    return found.size > kept.length / 2 ? new Set() : found;
  } catch {
    return new Set();
  }
}

export interface Checked { content: string; removed: string[] }
export type Step = <T>(step: string, fn: () => Promise<T>) => Promise<T>;

/**
 * Controllo dei riscontri. Una battuta con affermazioni senza fonte si RISCRIVE da capo (rattoppata suonava sconnessa);
 * passa la prima che il controllo non tocca. Se nessuna passa, si taglia quella con meno bocciature, orfane comprese.
 */
export async function checkAndRewrite(
  llm: Llm, opts: { botName: string; known: string[]; said: string; hearsay?: string[]; selfFacts?: string[] }, content: string, rewrite: () => Promise<string | null>, timed: Step,
): Promise<Checked> {
  const { botName, known, said, hearsay = [], selfFacts = [] } = opts;
  const check = (text: string) => removeUnsupported(llm, botName, text, known, said, hearsay, selfFacts);
  let best = await timed('verify', () => check(content));
  const rejected = [...best.removed];
  if (best.removed.length === 0) return { content: best.content, removed: [] };

  for (let attempt = 1; attempt <= REWRITES; attempt++) {
    const next = await timed(`redo${attempt}`, rewrite);
    if (!next) continue;
    const checked = await timed(`verify${attempt + 1}`, () => check(next));
    rejected.push(...checked.removed);
    if (checked.removed.length === 0) return { content: checked.content, removed: rejected };
    if (checked.removed.length < best.removed.length) best = checked;
  }

  const kept = splitSentences(best.content);
  if (kept.length < 2) return { content: best.content, removed: rejected };
  const orphans = await timed('orphans', () => findOrphans(llm, kept, best.removed));
  rejected.push(...kept.filter((_, i) => orphans.has(i)).map((s) => s.text));
  return { content: joinSentences(kept.filter((_, i) => !orphans.has(i))), removed: rejected };
}
