import type { Llm } from '../../shared/ollama';
import type { TurnContext } from '../pipeline/types';
import { formatTranscript } from '../prompt';

export const MAX_SUMMARY_CHARS = 2000;

const SCHEMA = { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] };

/** Se il modello fallisce lo scambio non va perso: si accoda grezzo, tenendo la parte più recente. */
function rawFallback(previous: string | undefined, ctx: TurnContext, reply: string): string {
  const said = ctx.history.at(-1)?.content ?? '';
  const line = `L'altro ha detto: «${said.slice(0, 200)}». ${ctx.bot.name} ha risposto: «${reply.slice(0, 300)}».`;
  return [previous, line].filter(Boolean).join(' ').slice(-MAX_SUMMARY_CHARS);
}

/**
 * Il riassunto è la memoria oltre la chat recente: cosa è successo tra il bot e questa persona. Si aggiorna a OGNI battuta
 * (chi se ne va non deve portarsi via l'ultimo scambio) e parte dal precedente, non lo riscrive da capo.
 */
export async function updateSummary(llm: Llm, ctx: TurnContext, previous: string | undefined, reply: string): Promise<string> {
  const { bot } = ctx;
  const other = ctx.otherName ?? 'lo straniero';
  const system = [
    `Tieni la memoria di ${bot.name} su ${other}. Produci SOLO un JSON {"summary": "..."}: il diario, in terza persona, di cosa è successo tra loro e come si sono lasciati, al massimo ${MAX_SUMMARY_CHARS} caratteri.`,
    'Riporta tutto il riassunto precedente e aggiungi lo scambio nuovo, senza ripetere e senza inventare nulla che non sia scritto. Conserva nomi, richieste, offese, favori, promesse, prezzi pattuiti e segreti detti; se lo spazio non basta, stringi per primi i convenevoli e i gesti. Niente nomi che non compaiono nel testo.',
  ].join('\n');
  const user = [
    `[Riassunto precedente] ${previous ?? '(nessuno)'}`,
    '',
    '[Scambio]',
    formatTranscript(ctx.history.slice(-3)),
    `${bot.name}: ${reply}`,
  ].join('\n');

  try {
    const raw = (await llm.generateJson(
      [{ role: 'system', content: system }, { role: 'user', content: user }],
      SCHEMA,
      { temperature: 0.2, numPredict: 900 },
    )) as { summary?: unknown };
    const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
    return summary.length >= 10 ? summary.slice(0, MAX_SUMMARY_CHARS) : rawFallback(previous, ctx, reply);
  } catch {
    return rawFallback(previous, ctx, reply);
  }
}
