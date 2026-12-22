import { describeAppearance } from './psyche/appearance';
import { ImpressionCache, type ImpressionMatch } from './psyche/impression';
import type { Llm } from '../shared/ollama';
import type { BotConfig } from './config';
import type { World } from '../world/world';
import { weatherLines, type BotEnvironment } from './environment';
import { hasRequest, knowledgeLines, knowledgeVocabulary, NO_REQUEST, type InfoRequest } from './knowledge';
import { DEFAULT_PIPELINE, generateReply, type PipelineOptions } from './pipeline';
import type { Plan, StepTrace, TurnContext } from './pipeline/types';
import type { HistoryLine } from './prompt';
import { appraiseIncoming, type Appraisal } from './psyche/appraise';
import { buildPsycheLines } from './psyche/blocks';
import type { StateStore } from './psyche/store';
import { distrusted, extractMemories, findHook, heardLines, promiseLines, sharesGossip, withheldLine } from './psyche/promises';
import { checkAndRewrite } from './psyche/repair';
import { applyAppraisal, finishTurn, loadTurnState, playerTextSinceLastReply, type ImpressionLookup, type TurnState } from './psyche/turn';
import type { Pad, Relation } from './psyche/types';
import { logger } from '../shared/logger';

/** Quante battute precedenti del bot si confrontano per rilevare le ripetizioni. */
const COMPARE_LAST_OWN = 4;

export interface ReplyDeps {
  llm: Llm;
  store: StateStore;
  world: World;
  pipeline?: PipelineOptions;
  /** Giudizi sull'aspetto già calcolati: se manca, ogni battuta li ricalcola. */
  impressions?: ImpressionCache;
  now?: () => Date;
}

/** Tutto ciò che è successo per produrre una battuta: serve al pannello di debug e allo storico. */
export interface ReplyDebug {
  totalMs: number;
  steps: StepTrace[];
  /** Difetti rimasti nella battuta pubblicata (vuoto = pulita). */
  issues: string[];
  plan: Plan | null;
  critique: string[];
  /** Frasi tolte perché senza riscontro. */
  removed: string[];
  appraisal: { events: Appraisal['events']; introducedName: string | null; facts: string[]; infoRequest: InfoRequest } | null;
  /** Umore con cui parlava a questa persona, prima e dopo aver reagito a ciò che ha detto. */
  moodBefore: Pad;
  moodAfter: Pad;
  /** Il rapporto a fine turno. */
  relation: Relation | null;
  /** Le righe di prompt su meteo, conoscenza del mondo e psiche. */
  /** Cosa il bot vede dell'altro (righe di aspetto) e le categorie della scheda che il modello ha riconosciuto, con la frase che le giustifica. */
  appearanceSeen: string[];
  impressions: { category: string; evidence: string }[];
  weather: string[];
  knowledge: string[];
  psyche: string[];
}

export interface ReplyResult { content: string; debug: ReplyDebug }

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/**
 * Una battuta del bot, adesso. Prima reagisce a ciò che l'altro ha appena fatto (umore, rapporto, nome detto), poi risponde
 * (scaletta → bozza → formato → controlli), infine chiude il turno (conteggio, riassunto). Ritorna null se non c'è niente a cui
 * rispondere (storia vuota o ultima battuta già del bot) o se il modello non produce testo.
 */
export async function respond(bot: BotConfig, fullHistory: HistoryLine[], deps: ReplyDeps): Promise<ReplyResult | null> {
  const startedAt = Date.now();
  const now = (deps.now ?? (() => new Date()))();
  const history = fullHistory.slice(-bot.historySize);
  const lookup = (id: string) => deps.world.getAppearance(id);
  const environment = await deps.world.getEnvironment();

  const extra: StepTrace[] = [];
  const timed = async <T>(step: string, fn: () => Promise<T>): Promise<T> => {
    const at = Date.now();
    try { return await fn(); } finally { extra.push({ step, ms: Date.now() - at }); }
  };

  // Le categorie d'aspetto della scheda («sembra un agente») le riconosce il modello, una volta per persona (cache).
  const categories = bot.attitudes.flatMap((a, index) => (a.match.appearsLike ? [{ index, text: a.match.appearsLike }] : []));
  const useImpression = (deps.pipeline?.impression ?? true) && categories.length > 0;
  const impressionCache = deps.impressions ?? new ImpressionCache();
  const lastSpeaker = history.at(-1)?.characterId;
  let recognized: ImpressionMatch[] = [];
  const impress: ImpressionLookup = async (id, appearance) => {
    if (!useImpression || !appearance) return new Set();
    const r = await impressionCache.resolve(deps.llm, appearance, categories);
    if (!r) return new Set();
    if (!r.cached) extra.push({ step: 'impression', ms: r.ms });
    if (id === lastSpeaker) recognized = r.matches;
    return new Set(r.matches.map((m) => m.index));
  };

  const initial = await loadTurnState(deps.store, bot, history, now, lookup, impress);
  if (!initial) return null;

  // Prima si reagisce a ciò che l'altro ha fatto, poi si risponde: chi viene insultato risponde già arrabbiato,
  // chi si presenta viene chiamato per nome.
  const playerText = playerTextSinceLastReply(history, bot.characterId, initial.interlocutorId);
  const tags = await deps.world.getLocationTags();
  const appraisal = await timed('appraisal', () => appraiseIncoming(deps.llm, contextFor(bot, history, initial, environment), playerText, tags));
  await applyAppraisal(deps.store, bot, initial, appraisal, playerText);
  const state = (await loadTurnState(deps.store, bot, history, now, lookup, impress))!;

  // Se chiede di luoghi o di ambientazione si interroga il mondo, invece di lasciare che il modello inventi.
  const request = appraisal?.infoRequest ?? NO_REQUEST;
  const knowledge = hasRequest(request)
    ? await timed('knowledge', () => deps.world.getKnowledge({
        tags: request.tags,
        ...(request.placeName ? { placeName: request.placeName } : {}),
        ...(request.needsLore ? { query: playerText.slice(0, 200) } : {}),
        fromLocationId: bot.locationId,
        knownDistricts: bot.knows,
      }))
    : null;
  const world = { lines: knowledgeLines(request, knowledge), vocabulary: knowledgeVocabulary(knowledge) };

  const open = await deps.store.getPromises(bot.characterId);
  const heard = await deps.store.getHeard(bot.characterId);
  const talk = history.filter((h) => h.characterId !== bot.characterId).slice(-3).map((h) => h.content).join(' ');
  const bond = state.relation ?? { trust: 0, suspicion: 0 };
  const sharing = sharesGossip(bond, bot.shareTrust);
  const news = sharing ? heardLines(heard, state.interlocutorId, talk) : withheldLine(heard, state.interlocutorId, talk);
  const others = open.filter((p) => p.playerId !== state.interlocutorId);
  const hook = !distrusted(bond) && others.length > 0
    ? await timed('hook', () => findHook(deps.llm, others, playerText, bot.name, history.filter((h) => h.characterId === bot.characterId).map((h) => h.content), heard))
    : undefined;
  const promised = [...promiseLines(open, state.interlocutorId, distrusted(bond), sharing && news.length > 0, hook), ...news];
  const base = contextFor(bot, history, state, environment, world);
  // Promesse, indizi e voci sono cose che il bot sa: entrano nel prompt e nel testo da cui un nome può venire.
  const ctx = { ...base, psycheLines: [...base.psycheLines, ...promised], knownText: [base.knownText, ...promised].join(' ') };
  const result = await generateReply(deps.llm, ctx, deps.pipeline ?? DEFAULT_PIPELINE);
  if (!result) {
    logger.warn('Il modello ha restituito una risposta vuota', { bot: bot.name });
    return null;
  }
  // Ultimo passo sulla battuta, prima di ricordarla: ciò che non ha riscontro esce. Riassunto e riga del rapporto restano
  // fuori dai dati: contengono anche le invenzioni passate del bot, che così si confermerebbero da sole.
  const checked = await checkAndRewrite(deps.llm, {
    botName: bot.name, said: playerText, selfFacts: [bot.persona, bot.name, state.stance.backstory ?? ''],
    hearsay: [...heard.map((h) => h.quote), ...open.flatMap((p) => p.clues.map((c) => c.quote))],
    known: [bot.persona, ...world.lines, ...weatherFor(bot, history, state, environment), ...promised, state.stance.backstory ?? '', ...describeAppearance(state.appearance), ...(state.relation?.facts ?? [])],
  }, result.content, async () => (await generateReply(deps.llm, {
    ...ctx, psycheLines: [...ctx.psycheLines, 'IMPORTANTE: di ciò che ti chiedono sai solo quanto scritto qui sopra. Non dire di conoscere, aver sentito o visto altro: rispondi, fai domande, occupati del tuo lavoro. Di te sai solo ciò che dice la tua persona, mestiere compreso: non attribuirti ruoli o proprietà (se ti chiedono se sei il padrone e non lo sei, dillo).'],
  }, deps.pipeline ?? DEFAULT_PIPELINE))?.content ?? null, timed);
  const content = checked.content || '*Scuote appena il capo.*';
  await timed('summary', () => finishTurn(deps.store, deps.llm, ctx, state, content));
  await timed('memories', async () => {
    const learned = await extractMemories(deps.llm, ctx, state.interlocutorId, state.interlocutorName, playerText, content, open, heard, now);
    for (const p of learned.promises) await deps.store.savePromise(p);
    for (const h of learned.heard) await deps.store.saveHeard(h);
  });

  const [relation] = [...(await deps.store.getRelations(bot.characterId, [state.interlocutorId])).values()];
  return {
    content,
    debug: {
      totalMs: Date.now() - startedAt,
      steps: [...extra.filter((s) => s.step === 'impression' || s.step === 'appraisal'), ...result.trace, ...extra.filter((s) => s.step !== 'impression' && s.step !== 'appraisal')],
      issues: result.issues.map((i) => i.type),
      plan: result.plan,
      critique: result.critique,
      removed: checked.removed,
      appraisal: appraisal ? { events: appraisal.events, introducedName: typeof appraisal.introducedName === 'string' ? appraisal.introducedName : null, facts: asStrings(appraisal.facts), infoRequest: appraisal.infoRequest } : null,
      moodBefore: initial.effectiveMood,
      moodAfter: state.effectiveMood,
      relation: relation ?? null,
      appearanceSeen: describeAppearance(state.appearance),
      impressions: recognized.map((m) => ({ category: m.text, evidence: m.evidence })),
      weather: weatherFor(bot, history, state, environment),
      knowledge: world.lines,
      psyche: ctx.psycheLines,
    },
  };
}

function contextFor(bot: BotConfig, history: HistoryLine[], state: TurnState, env: BotEnvironment | null, world: { lines: string[]; vocabulary: string[] } = { lines: [], vocabulary: [] }): TurnContext {
  const weather = weatherFor(bot, history, state, env);
  const psycheLines = buildPsycheLines({
    psyche: bot.psyche,
    mood: state.effectiveMood,
    relation: state.relation,
    stance: state.stance,
    appearance: state.appearance,
    ...(state.knownName ? { name: state.knownName } : {}),
    now: state.now,
    others: state.others,
    environment: weather,
    knowledge: world.lines,
  });
  return {
    bot,
    history: state.history,
    previousOwn: history.filter((h) => h.characterId === bot.characterId).slice(-COMPARE_LAST_OWN).map((h) => h.content),
    // Nomi e parole valgono solo se il modello li ha visti (persona, chat, rapporto, luoghi e meteo di questo turno): tutto
    // il resto, se lo scrive, è inventato. Non le righe di prompt intere: contengono anche i divieti («niente neve»)
    // che altrimenti renderebbero lecite proprio le parole vietate.
    knownText: [
      bot.persona, bot.name, ...(weather.length > 0 && env ? env.words : []), ...world.vocabulary,
      state.stance.label ?? '', state.stance.backstory ?? '', ...state.stance.hints, ...state.others,
      ...history.flatMap((h) => [h.characterName, h.content]),
    ].join(' '),
    psyche: bot.psyche,
    mood: state.effectiveMood,
    relation: state.relation,
    genderKnown: !!state.appearance?.gender,
    ...(state.appearance?.gender ? { otherGender: state.appearance.gender } : {}),
    psycheLines,
    ...(state.knownName ? { otherName: state.knownName } : {}),
  };
}

/** Le righe sul meteo per questo turno: vuote se non c'è motivo di parlarne (un 12B lo ripeterebbe in ogni battuta). */
function weatherFor(bot: BotConfig, history: HistoryLine[], state: TurnState, env: BotEnvironment | null): string[] {
  return weatherLines(env, {
    lastPlayerText: playerTextSinceLastReply(history, bot.characterId, state.interlocutorId),
    position: history.at(-1)?.position,
    ownLines: history.filter((h) => h.characterId === bot.characterId).map((h) => h.content),
  });
}
