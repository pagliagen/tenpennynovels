import { describeAppearance } from './psyche/appearance';
import { ImpressionCache, type ImpressionMatch } from './psyche/impression';
import type { Llm } from '../shared/ollama';
import type { BotConfig } from './config';
import type { World } from '../world/world';
import { weatherLines, type BotEnvironment } from './environment';
import { hasRequest, knowledgeLines, knowledgeVocabulary, NO_REQUEST, type InfoRequest } from './knowledge';
import type { StepTrace, TurnContext } from './pipeline/types';
import type { HistoryLine } from './prompt';
import { appraiseIncoming, type Appraisal } from './psyche/appraise';
import { buildPsycheLines } from './psyche/blocks';
import type { StateStore } from './psyche/store';
import { alreadyAsked, withoutNames, distrusted, heardLines, promiseLines, PROMISES_IN_PROMPT, sharesGossip, withheldLine } from './psyche/promises';
import { addressLine, decideAddress } from './mind/address';
import { refine, type Source } from './mind/judge';
import { learn } from './mind/learn';
import { factsAboutOther, readMessage } from './mind/read';
import { commitmentsIn } from './mind/remember';
import { buildBrief, writeReply } from './mind/write';
import { repeatedFrom, repeatFeedback, hasSpeech, SPEECH_FEEDBACK } from './mind/repeat';
import { splitSentences } from './psyche/verify';
import { applyAppraisal, finishTurn, loadTurnState, playerTextSinceLastReply, type ImpressionLookup, type TurnState } from './psyche/turn';
import type { Pad, Relation } from './psyche/types';
import { logger } from '../shared/logger';

/** Quante battute precedenti del bot si confrontano per rilevare le ripetizioni. */
const COMPARE_LAST_OWN = 4;

/** Cosa si può regolare dal sito: il riconoscimento dell'aspetto e quante riscritture può chiedere il giudice. */
export interface PipelineOptions { impression: boolean; maxRewrites: number }
export const DEFAULT_PIPELINE: PipelineOptions = { impression: true, maxRewrites: 2 };

/** I passi che chiamano il modello: ognuno può averne uno proprio (`OPENROUTER_STEP_MODELS`). */
export type LlmStep = 'impression' | 'read' | 'appraisal' | 'draft' | 'judge' | 'summary' | 'memories';

export interface ReplyDeps {
  llm: Llm;
  /** Il modello di un passo, se diverso dal predefinito. */
  llmFor?: (step: LlmStep) => Llm | undefined;
  store: StateStore;
  world: World;
  pipeline?: Partial<PipelineOptions>;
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
  /** Riscritture fatte dal giudice (0 = la prima bozza era pulita). */
  rewrites: number;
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
  /** Cosa ha classificato la lettura di ciò che ha scritto l'altro. */
  reading: { items: { about: string; fact: string; confidential: boolean }[]; touches: number[] };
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
  const llmFor = (step: LlmStep): Llm => deps.llmFor?.(step) ?? deps.llm;
  const categories = bot.attitudes.flatMap((a, index) => (a.match.appearsLike ? [{ index, text: a.match.appearsLike }] : []));
  const useImpression = (deps.pipeline?.impression ?? true) && categories.length > 0;
  const impressionCache = deps.impressions ?? new ImpressionCache();
  const lastSpeaker = history.at(-1)?.characterId;
  let recognized: ImpressionMatch[] = [];
  const impress: ImpressionLookup = async (id, appearance) => {
    if (!useImpression || !appearance) return new Set();
    const r = await impressionCache.resolve(llmFor('impression'), appearance, categories);
    if (!r) return new Set();
    if (!r.cached) extra.push({ step: 'impression', ms: r.ms });
    if (id === lastSpeaker) recognized = r.matches;
    return new Set(r.matches.map((m) => m.index));
  };

  const initial = await loadTurnState(deps.store, bot, history, now, lookup, impress);
  if (!initial) return null;

  // Prima si LEGGE ciò che l'altro ha scritto (campi classificati), poi si reagisce (umore, rapporto, nome), poi si risponde.
  const playerText = playerTextSinceLastReply(history, bot.characterId, initial.interlocutorId);
  const tags = await deps.world.getLocationTags();
  const open = await deps.store.getPromises(bot.characterId);
  const heard = await deps.store.getHeard(bot.characterId);
  const listed = open.slice(-PROMISES_IN_PROMPT);
  const ownLines = history.filter((h) => h.characterId === bot.characterId).map((h) => h.content);
  const reading = await timed('read', () => readMessage(llmFor('read'), {
    botName: bot.name, otherName: initial.knownName ?? 'chi ti parla', playerText,
    open: listed.map((p) => ({ about: withoutNames(p.about, [p.knownAs, p.playerName], 'quella persona'), ...(p.asked ? { asked: withoutNames(p.asked, [p.knownAs, p.playerName], 'quella persona') } : {}), mine: p.playerId === initial.interlocutorId })),
  }));
  const appraised = await timed('appraisal', () => appraiseIncoming(llmFor('appraisal'), contextFor(bot, history, initial, environment), playerText, tags));
  // I fatti sulla vita di chi scrive li decide la lettura (campo `about`), non l'elenco libero della valutazione.
  const appraisal = appraised ? { ...appraised, facts: factsAboutOther(reading) } : null;
  await applyAppraisal(deps.store, bot, initial, appraisal, playerText);
  const state = (await loadTurnState(deps.store, bot, history, now, lookup, impress))!;

  // Come si rivolge a lui: deciso una volta e salvato, non indovinato a ogni battuta.
  const address = decideAddress({ relation: state.relation, ...(bot.address ? { botAddress: bot.address } : {}), appearance: state.appearance });
  if (state.relation && state.relation.address !== address) await deps.store.saveRelation({ ...state.relation, address });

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

  const talk = history.filter((h) => h.characterId !== bot.characterId).slice(-3).map((h) => h.content).join(' ');
  const bond = state.relation ?? { trust: 0, suspicion: 0 };
  const sharing = sharesGossip(bond, bot.shareTrust);
  const news = sharing ? heardLines(heard, state.interlocutorId, talk) : withheldLine(heard, state.interlocutorId, talk);
  // L'aggancio lo dice la lettura (campo `touches`); chiedere o no lo decide il codice: una volta per conversazione, mai a chi non ci si fida.
  const hook = !distrusted(bond) ? reading.touches.map((n) => listed[n - 1]).find((p): p is NonNullable<typeof p> => !!p && p.playerId !== state.interlocutorId && !alreadyAsked(p, ownLines, bot.name)) : undefined;
  const promised = [...promiseLines(open, state.interlocutorId, distrusted(bond), sharing && news.length > 0, hook), ...news];
  const base = contextFor(bot, history, state, environment, world);
  const gender = state.appearance?.gender;
  const brief = buildBrief({ persona: bot.persona, sections: base.psycheLines, address: addressLine(address, gender), promised });
  const write = (feedback?: string) => writeReply(llmFor('draft'), { bot, history: base.history, brief, ...(feedback ? { feedback } : {}) });
  let first = await timed('draft', () => write());
  // Se riprende frasi già dette si riscrive una volta; si tiene la bozza con meno riprese.
  const repeats = repeatedFrom(first, base.previousOwn);
  if (first && repeats.length > 0) {
    const again = await timed('draft', () => write(repeatFeedback(repeats)));
    if (again && repeatedFrom(again, base.previousOwn).length < repeats.length) first = again;
  }
  // Solo gesti, nessuna parola: si riscrive una volta e si tiene la bozza che parla (se nessuna parla, resta la prima).
  if (first && !hasSpeech(first)) {
    const spoken = await timed('draft', () => write(SPEECH_FEEDBACK));
    if (spoken && hasSpeech(spoken)) first = spoken;
  }
  if (!first) {
    logger.warn('Il modello ha restituito una risposta vuota', { bot: bot.name });
    return null;
  }
  // Fonti del giudizio: prima ciò che descrive il personaggio, poi ciò che sa; le voci sono marcate come dette da altri. Il
  // riassunto del rapporto NON è una fonte: contiene anche le invenzioni passate, che così si confermerebbero da sole.
  const persona = [...splitSentences(bot.persona), ...splitSentences(state.stance.backstory ?? ''), ...open.map((p) => ({ text: p.about, action: false }))].map((x): Source => ({ text: x.text }));
  const facts = [...world.lines, ...weatherFor(bot, history, state, environment), ...describeAppearance(state.appearance), ...(state.relation?.facts ?? [])].map((text): Source => ({ text }));
  const hearsay = [...heard.map((h) => h.quote), ...open.flatMap((p) => p.clues.map((c) => c.quote))].map((text): Source => ({ text, hearsay: true }));
  const theirs = factsAboutOther(reading).map((text): Source => ({ text: `[dell'altro] ${text}` }));
  const judged = { botName: bot.name, sources: [...persona, ...facts, ...theirs, ...hearsay], address, ...(gender ? { gender } : {}) };
  const checked = await timed('judge', () => refine(llmFor('judge'), judged, first, async (feedback) => write(feedback), deps.pipeline?.maxRewrites ?? DEFAULT_PIPELINE.maxRewrites));
  const content = checked.content || '*Scuote appena il capo.*';
  const ctx = { ...base, psycheLines: [...base.psycheLines, ...promised], knownText: [base.knownText, ...promised].join(' ') };
  await timed('summary', () => finishTurn(deps.store, llmFor('summary'), ctx, state, content));
  await timed('memories', async () => {
    const commitments = await commitmentsIn(llmFor('memories'), { botName: bot.name, otherName: state.interlocutorName, playerText, reply: content, open: listed.filter((p) => p.playerId === state.interlocutorId).map((p) => p.about) });
    const learned = learn({ botId: bot.characterId, playerId: state.interlocutorId, playerName: state.interlocutorName, ...(state.knownName ? { knownAs: state.knownName } : {}), playerText, listed, known: heard, reading, commitments, now });
    for (const p of learned.promises) await deps.store.savePromise(p);
    for (const h of learned.heard) await deps.store.saveHeard(h);
  });

  const [relation] = [...(await deps.store.getRelations(bot.characterId, [state.interlocutorId])).values()];
  return {
    content,
    debug: {
      totalMs: Date.now() - startedAt,
      steps: extra,
      issues: [...checked.flags.map((f) => f.reason), ...(checked.unjudged ? ['non-giudicata'] : [])],
      rewrites: checked.rewrites,
      removed: checked.removed,
      appraisal: appraisal ? { events: appraisal.events, introducedName: typeof appraisal.introducedName === 'string' ? appraisal.introducedName : null, facts: asStrings(appraisal.facts), infoRequest: appraisal.infoRequest } : null,
      moodBefore: initial.effectiveMood,
      moodAfter: state.effectiveMood,
      relation: relation ?? null,
      reading: { items: reading.items.map((i) => ({ about: i.about, fact: i.fact, confidential: i.confidential })), touches: reading.touches },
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
