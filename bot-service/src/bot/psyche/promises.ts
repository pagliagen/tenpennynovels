import type { BotPromise, Heard } from './types';

/** Quante promesse aperte entrano nel prompt (le più recenti) e quanti indizi per ciascuna. */
export const PROMISES_IN_PROMPT = 8;
const CLUES_IN_PROMPT = 5;
const HEARD_RELEVANT = 5;
const HEARD_RECENT = 2;

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Chi ha detto o chiesto non va rivelato ad altri: il divieto nel prompt non basta (visto dal vivo), il nome si toglie. */
export function withoutNames(text: string, names: (string | undefined)[], replacement: string): string {
  const full = names.filter((n): n is string => !!n);
  // I nomi più lunghi per primi: «Linda» prima di «Linda Ashworth» lascerebbe «Ashworth» (visto dal vivo).
  return [...full, ...full.flatMap((n) => n.split(' '))]
    .filter((n) => n.length >= 3)
    .sort((a, b) => b.length - a.length)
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
