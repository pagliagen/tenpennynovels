import { randomUUID } from 'node:crypto';
import type { Llm } from '../../shared/ollama';
import type { TurnContext } from '../pipeline/types';
import type { BotPromise, Heard } from './types';

/** I fatti personali di chi parla (nome, lavoro, casa, stato d'animo) non sono voci da riferire ad altri: il prompt non basta a escluderli. */
export const SELF_TALK = /(?<![\p{L}])(dove lavoro|lavoro (come|per|da|a|in)|cucio|mi chiamo|il mio nome|abito|vivo (a|in)|la mia (camera|casa|stanza)|mi sento|sono (arrivat|stanc|sol)\p{L}*|mio|mia|miei|mie|ero|ricordo|comprai|andai|ebbi|ho (perso|tagliato|finito|comprato|lavorato|speso|suonato))(?![\p{L}])/iu;

/** Un discorso rivolto al bot (richiesta, ordine, offerta) non è una notizia da ripetere ad altri. */
const ADDRESSED_TO_BOT = /^se (voi |lei )?\p{L}+|(?<![\p{L}])(vi|ti|le) pago|(?<![\p{L}])(venite|vieni|dimmi|ditemi|fatemi|fammi|avvisatemi|avvisami)(?![\p{L}])|(?<![\p{L}])me lo (dite|dici|direte|dirai|fate|farete)/iu;

/** Un impegno si riconosce da un futuro in prima persona (o «prometto», «posso…»): senza, il modello registrava anche i consigli. */
const COMMITMENT = /(?<![\p{L}])(?!però)\p{L}+(rò|remo)(?![\p{L}])|(?<![\p{L}])(prometto|ti faccio sapere|vi faccio sapere|farei (sapere|un cenno))(?![\p{L}])/iu;
/** Quante promesse aperte entrano nel prompt (le più recenti) e quanti indizi per ciascuna. */
export const PROMISES_IN_PROMPT = 8;
const CLUES_IN_PROMPT = 5;
const MAX_CLUES = 20;
const HEARD_RELEVANT = 5;
const HEARD_RECENT = 2;

const SCHEMA = {
  type: 'object',
  properties: {
    promises: { type: 'array', maxItems: 1, items: { type: 'object', properties: { quote: { type: 'string' }, about: { type: 'string' }, subject: { type: 'string' } }, required: ['quote', 'about', 'subject'] } },
    news: { type: 'array', maxItems: 3, items: { type: 'object', properties: { quote: { type: 'string' }, secret: { type: 'boolean' }, n: { type: 'integer' } }, required: ['quote', 'secret', 'n'] } },
  },
  required: ['promises', 'news'],
};

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Una citazione vale solo se compare davvero nel testo: il modello non può inventare promesse o indizi. */
const quoted = (quote: unknown, text: string): quote is string => typeof quote === 'string' && norm(quote).length >= 8 && norm(text).includes(norm(quote));

export interface Learned { promises: BotPromise[]; heard: Heard[] }

/**
 * Dopo la battuta: cosa il bot si è impegnato a fare e cosa l'altro ha detto che serve a una promessa fatta a qualcun altro.
 * L'elenco è del bot, non del singolo rapporto. Fallimento = niente di nuovo, mai un errore al giocatore.
 */
export async function extractMemories(
  llm: Llm, ctx: TurnContext, playerId: string, playerName: string, playerText: string, reply: string, open: BotPromise[], known: Heard[], now: Date,
): Promise<Learned> {
  const listed = open.slice(-PROMISES_IN_PROMPT);
  const system = [
    `Analizzi uno scambio di ${ctx.bot.name} in una chat di gioco di ruolo. Produci SOLO un JSON.`,
    `- "promises": cose NUOVE che ${ctx.bot.name}, nella sua risposta, si impegna o si offre di fare in futuro per l'altro (es. tenere le orecchie aperte, procurare qualcosa). "quote" = le parole esatte della risposta; "subject" = la persona o la cosa precisa su cui l'altro chiede notizie o aiuto, con le parole del SUO messaggio (es. «Tom Reed»), altrimenti stringa vuota. "about" = la promessa in una frase completa, con di chi o di cosa si tratta: se riguarda notizie, nomina la persona o la cosa cercata come l'ha chiesta l'altro nel suo messaggio (es. «tenere le orecchie aperte su Tom Reed, il cugino dell'altra»), mai una formula generica come «tenere d'occhio i clienti». Vale solo un impegno che prende in prima persona verso chi gli sta parlando: gesti immediati (servire da bere), consigli, inviti o ciò che faranno altri non sono promesse. Passare un messaggio per una promessa già in elenco non ne è una nuova. Non ripetere quelle già in elenco.`,
    '- "news": notizie che L\'ALTRO racconta su persone, luoghi o fatti, che un giorno si potrebbero riferire ad altri. "quote" = le sue parole esatte. Non sono notizie: saluti, ordinazioni, domande, opinioni sul bot, i fatti personali di chi parla (come si chiama, il suo lavoro, dove abita, come sta, cosa sente: contano solo persone, luoghi ed eventi che riguardano altri) e soprattutto richieste, ordini o discorsi rivolti al personaggio («se sapete qualcosa ditemelo», «vi pago per…»). "secret": true se chiede che resti fra loro o è chiaramente una confidenza personale. "n": il numero della promessa in elenco a cui la notizia serve, 0 se a nessuna.',
    'Nel dubbio le liste restano vuote.',
  ].join('\n');
  const user = [
    '[Promesse già in elenco]',
    ...(listed.length > 0 ? listed.map((p, i) => `${i + 1}. ${p.about}`) : ['(nessuna)']),
    '',
    `[L'altro ha detto] ${playerText}`,
    `[Risposta di ${ctx.bot.name}] ${reply}`,
  ].join('\n');

  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA, { temperature: 0.1, numPredict: 600 })) as { promises?: unknown; news?: unknown };
    const changed = new Map<string, BotPromise>();
    // Una sola per scambio: chiedendone di più il modello registra due volte la stessa (visto dal vivo).
    for (const n of Array.isArray(raw.promises) ? (raw.promises as { quote?: unknown; about?: unknown; subject?: unknown }[]).slice(0, 1) : []) {
      let about = typeof n.about === 'string' ? n.about.trim().slice(0, 300) : '';
      // Il modello si aggancia alla frase della promessa («terrò d'occhio ogni cliente») e perde chi è cercato: il soggetto,
      // se l'altro l'ha scritto davvero, lo aggiunge il codice (senza, il passo che chiede agli altri non ha di cosa chiedere).
      const subject = typeof n.subject === 'string' ? n.subject.trim() : '';
      if (about.length >= 10 && subject.length >= 3 && subject.length <= 60 && norm(playerText).includes(norm(subject)) && !norm(about).includes(norm(subject))) {
        about = `${about.replace(/[.\s]+$/, '')}, a proposito di ${subject}.`.slice(0, 300);
      }
      if (about.length < 10 || !quoted(n.quote, reply) || !COMMITMENT.test(n.quote) || open.some((p) => p.playerId === playerId && norm(p.about) === norm(about))) continue;
      const id = randomUUID();
      changed.set(id, { id, botId: ctx.bot.characterId, playerId, playerName, ...(ctx.otherName ? { knownAs: ctx.otherName } : {}), about, asked: playerText.trim().slice(0, 400), clues: [], createdAt: now });
    }
    const heard: Heard[] = [];
    for (const n of Array.isArray(raw.news) ? (raw.news as { quote?: unknown; secret?: unknown; n?: unknown }[]) : []) {
      // Una confidenza resta nel riassunto di quel rapporto: non diventa né voce né indizio per altri.
      if (n.secret !== false || !quoted(n.quote, playerText) || ADDRESSED_TO_BOT.test(n.quote) || SELF_TALK.test(n.quote) || n.quote.trim().split(/\s+/).length < 4) continue;
      const quote = n.quote.slice(0, 300);
      // La notizia che serve a una promessa fatta a qualcun altro diventa un suo indizio.
      const p = listed[Number(n.n) - 1];
      if (p && p.playerId !== playerId) {
        const current = changed.get(p.id) ?? p;
        if (!current.clues.some((k) => norm(k.quote) === norm(quote))) {
          changed.set(p.id, { ...current, clues: [...current.clues, { fromId: playerId, fromName: playerName, ...(ctx.otherName ? { knownAs: ctx.otherName } : {}), quote, at: now }].slice(-MAX_CLUES) });
        }
      }
      if ([...known, ...heard].some((h) => norm(h.quote) === norm(quote))) continue;
      heard.push({ id: randomUUID(), botId: ctx.bot.characterId, fromId: playerId, fromName: playerName, ...(ctx.otherName ? { knownAs: ctx.otherName } : {}), quote, at: now });
    }
    return { promises: [...changed.values()], heard };
  } catch {
    return { promises: [], heard: [] };
  }
}

/** Chi ha detto o chiesto non va rivelato ad altri: il divieto nel prompt non basta (visto dal vivo), il nome si toglie. */
export function withoutNames(text: string, names: (string | undefined)[], replacement: string): string {
  const full = names.filter((n): n is string => !!n);
  return [...full, ...full.map((n) => n.split(' ')[0]!)]
    .filter((n) => n.length >= 3)
    .reduce((out, n) => out.replace(new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu'), replacement), text);
}

const keywords = (text: string): Set<string> => new Set(norm(text).split(' ').filter((w) => w.length >= 4 && !COMMON.has(w)));
const COMMON = new Set(['sono', 'siete', 'avete', 'hanno', 'quello', 'quella', 'questo', 'questa', 'come', 'cosa', 'quando', 'dove', 'perché', 'anche', 'ancora', 'molto', 'sapete', 'dire', 'detto', 'fatto', 'stato', 'essere', 'favore', 'buonasera', 'buongiorno', 'notizie']);

/** Ha sentito qualcosa di pertinente da un altro, ma non può dirlo a questa persona: non deve neppure negare di saperlo. */
export function withheldLine(all: Heard[], playerId: string, talk: string): string[] {
  const topic = keywords(talk);
  const relevant = all.some((h) => h.fromId !== playerId && [...keywords(h.quote)].some((w) => topic.has(w)));
  return relevant ? ['Su ciò che ti chiede hai sentito qualcosa, ma non ti fidi abbastanza di questa persona per dirlo. Non svelare cosa e non dire di non saperne nulla: tergiversa, chiedi perché le interessa, oppure di\' chiaramente che non ne parli con chi non conosci abbastanza.'] : [];
}

/**
 * Cosa, di ciò che ha sentito da ALTRI, il bot ha in mente adesso: quello che ha parole in comune col discorso e, se non c'è
 * nulla, le ultime due (le chiacchiere fresche). Poche di proposito: un 12B ripete tutto ciò che legge.
 */
export function heardLines(all: Heard[], playerId: string, talk: string): string[] {
  const others = all.filter((h) => h.fromId !== playerId);
  const topic = keywords(talk);
  const relevant = others
    .map((h) => ({ h, score: [...keywords(h.quote)].filter((w) => topic.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.h.at.getTime() - a.h.at.getTime())
    .slice(0, HEARD_RELEVANT)
    .map((x) => x.h);
  const chosen = relevant.length > 0 ? relevant : others.slice(-HEARD_RECENT);
  if (chosen.length === 0) return [];
  return [
    'Cose che hai sentito dire da altri (voci, non certezze). Usale come farebbe chiunque, solo se c\'entrano col discorso; dì che l\'hai sentito, non da chi. Le parole fra virgolette sono di chi le ha dette: non farle passare per cose viste da te.',
    ...chosen.map((h) => `- «${withoutNames(h.quote, [h.knownAs, h.fromName], 'quella persona')}»`),
  ];
}

/** Sotto questa fiducia, o sopra questo sospetto, di quella persona non si fida più: nemmeno la parola data vale. */
const BROKEN_TRUST = 25;
const HIGH_SUSPICION = 70;

export interface Trust { trust: number; suspicion: number }
export const distrusted = (r: Trust): boolean => r.trust < BROKEN_TRUST || r.suspicion >= HIGH_SUSPICION;
/** Le voci si raccontano solo a chi si è guadagnato la fiducia della scheda. Il filtro è qui e non nel prompt: ciò che il modello non legge non può dirlo. */
export const sharesGossip = (r: Trust, shareTrust: number): boolean => r.trust >= shareTrust && !distrusted(r);

/** Le promesse in frasi, viste da chi sta parlando adesso: a chi l'ha chiesta si riferisce, agli altri si domanda con discrezione. */
/** I nomi propri del soggetto di una promessa (Tom Reed), esclusi quelli delle persone coinvolte. */
function subjectWords(p: BotPromise, botName: string): string[] {
  const people = new Set([...botName.split(' '), ...p.playerName.split(' '), ...(p.knownAs ?? '').split(' ')].map((w) => w.toLowerCase()));
  return (p.about.match(/\p{Lu}\p{Ll}+/gu) ?? []).filter((w) => !people.has(w.toLowerCase()));
}

/** Il bot ha già chiesto di questo in questa conversazione (una domanda con il soggetto): non lo ripete a ogni battuta. */
export function alreadyAsked(p: BotPromise, ownLines: string[], botName: string): boolean {
  const subject = subjectWords(p, botName);
  return ownLines.some((l) => l.includes('?') && (subject.length === 0 || subject.some((w) => l.includes(w))));
}

/**
 * «Se si presta»: il modello giudica soltanto se l'altro ha offerto un aggancio naturale (il luogo, il mestiere, le persone
 * di cui parla l'impegno). Chiedere o no lo decide il codice: una volta sola per conversazione.
 */
export async function findHook(llm: Llm, others: BotPromise[], playerText: string, botName: string, ownLines: string[], heard: Heard[] = []): Promise<BotPromise | undefined> {
  const candidates = others.filter((p) => !alreadyAsked(p, ownLines, botName));
  if (candidates.length === 0 || !playerText.trim()) return undefined;
  const system = [
    'Giudichi se il discorso di una persona offre un AGGANCIO NATURALE per chiederle notizie su uno degli impegni elencati. Produci SOLO un JSON {"hook": numero}.',
    'C\'è aggancio se parla del luogo, del mestiere, della gente o dei fatti a cui l\'impegno si riferisce (es. l\'impegno riguarda un uomo sparito dal porto e lei lavora al porto o parla di chi sparisce). Un saluto, un\'ordinazione o un discorso su altro non è un aggancio. Nel dubbio 0.',
    '"hook" = il numero dell\'impegno, 0 se nessuno.',
  ].join('\n');
  // Il contesto dell'impegno: come l'ha chiesto chi l'ha chiesto (senza il suo nome), perché l'aggancio sta nei dettagli (il porto, il mestiere).
  const context = (p: BotPromise) => p.asked ? `«${withoutNames(p.asked, [p.knownAs, p.playerName], 'quella persona')}»` : heard.filter((h) => h.fromId === p.playerId).slice(-2).map((h) => `«${withoutNames(h.quote, [p.knownAs, p.playerName], 'quella persona')}»`).join(' ');
  const user = ['[IMPEGNI]', ...candidates.map((p, i) => `${i + 1}. ${withoutNames(p.about, [p.knownAs, p.playerName], 'quella persona')}${context(p) ? ` (come è stato chiesto: ${context(p)})` : ''}`), '', '[DISCORSO DELL\'ALTRO]', playerText.slice(0, 600)].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], { type: 'object', properties: { hook: { type: 'integer' } }, required: ['hook'] }, { temperature: 0, numPredict: 40 })) as { hook?: unknown };
    return typeof raw.hook === 'number' ? candidates[raw.hook - 1] : undefined;
  } catch {
    return undefined;
  }
}

export function promiseLines(open: BotPromise[], playerId: string, wary = false, hasNews = false, hook?: BotPromise): string[] {
  const listed = open.slice(-PROMISES_IN_PROMPT);
  const clues = (p: BotPromise) => p.clues.slice(-CLUES_IN_PROMPT).map((c) => `un avventore ha detto: «${c.quote}» (l\'ha vissuto chi parla, non tu)`).join('; ');
  const mine = listed.filter((p) => p.playerId === playerId);
  const others = listed.filter((p) => p.playerId !== playerId);
  // Di chi non si fida non riferisce nulla e non fa domande che scoprano gli affari altrui.
  if (wary) return mine.map((p) => `A questa persona avevi promesso: ${p.about} Ora non ti fidi più: non riferire ciò che sai.`);
  return [
    ...mine.map((p) => `A questa persona hai promesso: ${p.about} ${p.clues.length > 0 ? `Da allora hai raccolto: ${clues(p)}. Riferiscilo a questa persona già in questa battuta, in poche parole e come cosa sentita da un avventore (mai il suo nome), senza aggiungere altro.` : hasNews ? '' : 'Non hai ancora raccolto nulla: se te lo chiede, dillo.'}`.trim()),
    ...(others.length > 0 ? [
      'Impegni presi con altre persone. Se si presta, fai una domanda che ti aiuti; sii discreto: non dire chi te l\'ha chiesto e non tradire chi ti ha chiesto riservatezza.',
      ...others.map((p) => `- ${withoutNames(p.about, [p.knownAs, p.playerName], 'quella persona')}`),
      ...(hook ? [`Chi ti parla ha toccato un tema legato a un impegno: in questa battuta chiedigli, in una sola frase e con naturalezza, se ha sentito qualcosa su «${withoutNames(hook.about, [hook.knownAs, hook.playerName], 'quella persona')}». Non dire per chi lo chiedi.`] : []),
    ] : []),
  ];
}
