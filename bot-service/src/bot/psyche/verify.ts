import type { Llm } from '../../shared/ollama';

/** Una frase della battuta: parlata o dentro un'azione tra asterischi. */
export interface Sentence { text: string; action: boolean }

export function splitSentences(content: string): Sentence[] {
  return content.split(/(\*[^*]+\*)/).flatMap((part) => {
    const action = part.startsWith('*') && part.endsWith('*') && part.length > 2;
    const body = (action ? part.slice(1, -1) : part).trim();
    return body ? (body.match(/[^.!?…]+[.!?…]*["»”']*/g) ?? [body]).map((s) => ({ text: s.trim(), action })).filter((s) => /\p{L}/u.test(s.text)) : [];
  });
}

export function joinSentences(sentences: Sentence[]): string {
  const blocks: Sentence[] = [];
  for (const s of sentences) {
    const last = blocks.at(-1);
    if (last && last.action === s.action) last.text += ` ${s.text}`;
    else blocks.push({ ...s });
  }
  return blocks.map((b) => (b.action ? `*${b.text}*` : b.text)).join(' ');
}

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** «Se sentirò qualcosa ve lo farò sapere» è un impegno, non una notizia: il modello a volte lo bocciava e la promessa spariva. */
const CONDITIONAL_PROMISE = /^se (?!\p{L}*(ste|te|sse) ).*(?<![\p{L}])farò (sapere|un cenno)/iu;

/** Chi riferisce un racconto altrui deve dirlo. */
const ATTRIBUTED = /(avventor|qualcuno|un tale|un cliente|una persona|mi (è stato|hanno|ha) (detto|riferito|raccontato)|ho sentito|si dice|dicono|mi dicono|dicev|ha (detto|raccontato|riferito|visto|parlato))/iu;
const words = (s: string): string[] => norm(s).split(' ').filter((w) => w.length >= 4);
/**
 * «Ieri notte ho visto Tom salire su una chiatta», quando l'ha raccontato un altro, è falso anche se la fonte esiste: il
 * modello copia la citazione in prima persona e il giudice la trova nei dati. Lo decide il codice.
 */
const FIRST_PERSON_SIGHT = /(?<![\p{L}])(ho|abbiamo) (visto|incontrato|notato|parlato|incrociato)(?![\p{L}])/iu;
/** Ruoli e proprietà che il modello si attribuisce da solo («tengo le chiavi di questo posto», «sono il padrone»). */
const ROLE_CLAIM = /(?<![\p{L}])(padron[ei]|proprietari[oae]|titolare|gestore|gestisco|gestiamo|responsabile|direttore|capo|chiavi|di mia proprietà)(?![\p{L}])/iu;
const NEGATION = /(?<![\p{L}])non(?![\p{L}])/iu;
/** Un ruolo che la persona non ha è un'invenzione su di sé; negarlo («non sono il padrone») va bene. */
export function inventedRole(sentence: string, selfNorm: string): boolean {
  const m = ROLE_CLAIM.exec(sentence);
  return !!m && !NEGATION.test(sentence) && !selfNorm.includes(norm(m[0]));
}

/** «No, non sono il padrone»: negare un ruolo che la persona non ha è coerente con la persona, non un fatto nuovo. */
export function roleDenial(sentence: string, selfNorm: string): boolean {
  const m = ROLE_CLAIM.exec(sentence);
  return !!m && NEGATION.test(sentence) && !selfNorm.includes(norm(m[0]));
}

export function stolenAccount(sentence: string, hearsay: string[]): boolean {
  const said = new Set(words(sentence));
  const repeats = hearsay.some((quote) => words(quote).filter((w) => said.has(w)).length >= 3);
  // Anche con una premessa («ho sentito che: ho visto…») la citazione in prima persona suona come cosa vista da lui.
  return repeats && (!ATTRIBUTED.test(sentence) || FIRST_PERSON_SIGHT.test(sentence));
}

const SCHEMA = (n: number) => ({
  type: 'object',
  properties: {
    sentences: {
      type: 'array', minItems: n, maxItems: n,
      items: { type: 'object', properties: { n: { type: 'integer' }, claim: { type: 'boolean' }, source: { type: 'string' } }, required: ['n', 'claim', 'source'] },
    },
  },
  required: ['sentences'],
});

export interface Verified { content: string; removed: string[] }

/**
 * Toglie dalla battuta ciò che non ha riscontro. Il modello classifica ogni frase e indica la fonte, il codice controlla che la
 * fonte esista nei dati. Non riscrive mai: togliere non può aggiungere falsità. Se il controllo fallisce restano azioni e domande.
 */
export async function removeUnsupported(llm: Llm, botName: string, content: string, known: string[], said: string, hearsay: string[] = [], selfFacts: string[] = []): Promise<Verified> {
  const sentences = splitSentences(content);
  const data = known.filter(Boolean).join('\n');
  const system = [
    `Sei un controllore severo delle battute di ${botName} in un gioco di ruolo. Classifica OGNI frase numerata e produci SOLO un JSON.`,
    '"claim" = true se la frase dà un\'INFORMAZIONE che un altro giocatore potrebbe credere vera e usare: su persone, luoghi, fatti, notizie, prezzi, o su cosa il personaggio ha visto, sentito dire o sa. Anche se è vaga o allusiva («quel nome gira», «era uno che sapeva muoversi», «ho sentito qualcosa»). Valgono anche le supposizioni e le deduzioni su dove sia o cosa sia successo a qualcuno («se fosse in giro, qualcuno ne avrebbe parlato»). Valgono anche consigli e avvertimenti che presuppongono un fatto sul mondo («eviti i vicoli dietro la chiesa, ci sono troppi occhi curiosi», «stasera non è sicuro», «alla banchina c\'è sorveglianza»): se il pericolo o il luogo non sono nei dati, è un\'invenzione. Un consiglio generico sul comportamento («si riposi», «beva piano») non lo è.',
    '"claim" = false per: gesti e descrizione di ciò che fa o osserva adesso, saluti, offerte di servizio, domande, promesse per il futuro, ripetere ciò che l\'interlocutore ha appena detto, e le OPINIONI e i commenti personali senza dati verificabili («è una brutta serata», «non mi piace», «la gente è strana», metafore e paragoni, essere d\'accordo o no con l\'altro). Anche dire di NON sapere, NON aver visto o NON aver sentito qualcosa («non ho sentito nulla su di lui») non è un\'informazione.',
    'Anche i fatti NEGATIVI detti con certezza sono "claim" = true («non si è fatta vedere», «nessuno ha chiesto di lei», «non è passato nessuno»): senza dati sono un\'invenzione. Non lo sono «non so», «non ricordo», «non mi risulta», «non che io sappia»: una frase introdotta da una di queste formule, anche se poi dice che nessuno è venuto o ha chiesto, è prudente e va bene (claim = false).',
    'Restano "claim" = true i FATTI presentati come veri: com\'è il tempo (nebbia, pioggia) se non è nei dati, nomi, luoghi, numeri, cosa è successo o cosa ha visto qualcuno.',
    'Una frase che solo annuncia di aver sentito qualcosa è sostenuta se [CIÒ CHE SA] contiene voci o indizi raccolti: source = uno di quelli.',
    'Le frasi su CHI È il personaggio (nome, età, mestiere, da quanto fa questo lavoro, passato da marinaio) hanno come fonte la riga della sua persona: copia da lì.',
    '"source": se claim è true, copia le parole esatte di [CIÒ CHE SA] che dicono la STESSA cosa. Se non ci sono, stringa vuota. Ciò che dice l\'interlocutore non è una fonte di ciò che il personaggio sa.',
  ].join('\n');
  const user = [
    '[CIÒ CHE SA]', data || '(nulla)', '',
    '[CIÒ CHE HA DETTO L\'INTERLOCUTORE]', said, '',
    '[FRASI]', ...sentences.map((s, i) => `${i + 1}. ${s.action ? '(azione) ' : ''}${s.text}`),
  ].join('\n');

  let verdicts = new Map<number, { claim: boolean; source: string }>();
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA(sentences.length), { temperature: 0, numPredict: 300 + sentences.length * 90 })) as { sentences?: unknown };
    for (const v of Array.isArray(raw.sentences) ? (raw.sentences as { n?: unknown; claim?: unknown; source?: unknown }[]) : []) {
      if (typeof v.claim === 'boolean') verdicts.set(Number(v.n), { claim: v.claim, source: typeof v.source === 'string' ? v.source : '' });
    }
  } catch {
    verdicts = new Map();
  }

  const haystack = norm(data);
  const selfNorm = norm(selfFacts.join(' '));
  const selfWords = new Set(words(selfFacts.join(' ')));
  // Su di sé (persona, nome, passato) il modello riassume invece di copiare: vale la fonte che usa solo parole della persona.
  const selfSupported = (source: string) => { const w = words(source); return w.length >= 2 && w.every((x) => selfWords.has(x)); };
  const supported = (source: string) => norm(source).length >= 8 && (haystack.includes(norm(source)) || selfSupported(source));
  const introduces = new RegExp(`^(io )?(sono|mi chiamo|il mio nome è) ${norm(botName).replace(/ /g, ' ')}[.!]?$`, 'iu');
  const kept: Sentence[] = [];
  const removed: string[] = [];
  sentences.forEach((s, i) => {
    const v = verdicts.get(i + 1);
    // Una frase non giudicata vale come affermazione senza fonte, salvo gesti e domande.
    const ok = !stolenAccount(s.text, hearsay) && !inventedRole(s.text, selfNorm)
      && (s.text.endsWith('?') || introduces.test(norm(s.text)) || roleDenial(s.text, selfNorm) || CONDITIONAL_PROMISE.test(s.text) || (v ? !v.claim || supported(v.source) : s.action));
    if (ok) kept.push(s); else removed.push(s.text);
  });
  return { content: joinSentences(kept), removed };
}
