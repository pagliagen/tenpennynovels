import type { Llm } from '../../shared/ollama';
import { buildMessages, sanitizeReply, replyTokens } from '../prompt';
import { findIssues, lengthGap, issueFeedback, type Issue } from '../quality';
import { planReply } from './plan';
import { critiqueReply } from './critique';
import { rewriteReply, resizeReply } from './rewrite';
import { formatReply } from './format';
import type { Plan, StepTrace, TurnContext } from './types';

export interface PipelineOptions {
  /** Step 1: scaletta. */
  plan: boolean;
  /** Step 3: critico di contenuto; se trova problemi, riscrive (max `maxRewrites` volte). */
  critique: boolean;
  maxRewrites: number;
  /** Step 4: riscrittura nel formato corretto (ultimo, così garantisce la forma finale). */
  format: boolean;
  /** Rigenerazioni (via step formato + feedback) se restano difetti. */
  maxRevisions: number;
  /** Non è un passo della pipeline: lo legge il responder, che prima della valutazione fa riconoscere al modello le categorie d'aspetto della scheda. */
  impression: boolean;
}

/**
 * Il critico è spento di default: misurato con qwen3.5:9b-q8_0 su 8 prove,
 * segnala problemi inesistenti in 8/8 casi e la riscrittura che ne segue
 * peggiora il testo (pulite 6/8 contro 8/8 senza, a 18,6 s invece di 9,6).
 * Un modello più grande, o un critico su un modello diverso, potrebbe servire.
 */
export const DEFAULT_PIPELINE: PipelineOptions = { plan: true, critique: false, maxRewrites: 1, format: true, maxRevisions: 2, impression: true };

export interface PipelineResult {
  content: string;
  /** Difetti rimasti nella battuta finale. */
  issues: Issue[];
  /** Problemi di contenuto trovati dal critico (anche se poi corretti). */
  critique: string[];
  plan: Plan | null;
  trace: StepTrace[];
}

/**
 * Pipeline a step: scaletta → bozza → critico (+ riscrittura) → formato → controllo (+ revisione).
 * Ogni step ha un compito solo; il contesto del turno è `TurnContext`, dove
 * si aggiungono umore e rapporto col personaggio.
 */
export async function generateReply(
  llm: Llm,
  ctx: TurnContext,
  options: PipelineOptions = DEFAULT_PIPELINE,
): Promise<PipelineResult | null> {
  const trace: StepTrace[] = [];
  const timed = async <T>(step: string, fn: () => Promise<T>): Promise<T> => {
    const startedAt = Date.now();
    try {
      return await fn();
    } finally {
      trace.push({ step, ms: Date.now() - startedAt });
    }
  };
  const { bot } = ctx;

  const plan = options.plan ? await timed('plan', () => planReply(llm, ctx)) : null;

  const draftRaw = await timed('draft', () =>
    llm.generate(buildMessages(bot, ctx.history, { ...(plan ? { plan } : {}), psycheLines: ctx.psycheLines, genderKnown: ctx.genderKnown }), {
      temperature: bot.temperature,
      numPredict: replyTokens(bot.maxChars),
    }),
  );
  let content = sanitizeReply(draftRaw, bot.name);
  if (!content) return null;

  const critiqueFound: string[] = [];
  if (options.critique) {
    for (let i = 0; i < options.maxRewrites; i++) {
      const problems = await timed(`critique${i + 1}`, () => critiqueReply(llm, ctx, content, plan));
      if (problems.length === 0) break;
      critiqueFound.push(...problems);
      const rewritten = sanitizeReply(await timed(`rewrite${i + 1}`, () => rewriteReply(llm, ctx, content, problems)), bot.name);
      if (!rewritten) break;
      content = rewritten;
    }
  }

  if (options.format) {
    const formatted = sanitizeReply(await timed('format', () => formatReply(llm, ctx, content)), bot.name);
    if (formatted) content = formatted;
  }

  const bounds = { minChars: bot.minChars, maxChars: bot.maxChars };
  const audience = { gender: ctx.otherGender };
  let issues = findIssues(content, ctx.previousOwn, ctx.knownText, bounds, audience);
  for (let i = 0; i < options.maxRevisions && issues.length > 0; i++) {
    // La lunghezza non si corregge col passo formato (vieta di aggiungere testo): serve riscrivere il contenuto, poi riformattare.
    const offLength = issues.some((x) => x.type === 'short' || x.type === 'long');
    const revised = sanitizeReply(
      await timed(`revise${i + 1}`, async () => {
        if (!offLength) return formatReply(llm, ctx, content, issueFeedback(issues));
        const resized = await resizeReply(llm, ctx, content, issueFeedback(issues));
        return options.format && resized.trim() ? formatReply(llm, ctx, resized) : resized;
      }),
      bot.name,
    );
    if (!revised) break;
    const revisedIssues = findIssues(revised, ctx.previousOwn, ctx.knownText, bounds, audience);
    // Si tiene la versione migliore, non necessariamente l'ultima: meno difetti, e a parità la più vicina alla misura.
    if (revisedIssues.length < issues.length || (revisedIssues.length === issues.length && lengthGap(revised, bounds) <= lengthGap(content, bounds))) {
      content = revised;
      issues = revisedIssues;
    }
  }

  return { content, issues, critique: critiqueFound, plan, trace };
}
