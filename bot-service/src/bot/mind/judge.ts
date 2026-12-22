import type { Llm } from '../../shared/ollama';
import { joinSentences, splitSentences, type Sentence } from '../psyche/verify';
import type { Address } from './address';

/**
 * GIUDICARE: il modello classifica ogni frase della battuta su campi fissi (di che genere è, quale fonte la regge, se riporta
 * come vissuto ciò che è stato detto da altri, che forma di cortesia usa, a che genere si riferisce); il CODICE decide cosa
 * è un difetto. Niente elenchi di parole: «è un ruolo inventato» è una frase di genere `sé` senza fonte.
 */
export interface Source { text: string; /** Detta da altri (voce, indizio): non si può riportare come vista di persona. */ hearsay?: boolean }
export type FlagReason = 'invenzione' | 'racconto-altrui' | 'registro' | 'genere';
export interface Flag { sentence: number; text: string; reason: FlagReason }

const KINDS = ['fatto', 'sé', 'altro'] as const;
const norm = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const FORMS = ['tu', 'voi', 'Lei', 'nessuno'] as const;
const GENDERS = ['maschile', 'femminile', 'nessuno'] as const;

const SCHEMA = {
  type: 'object',
  properties: {
    sentences: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' }, claim: { type: 'string' }, kind: { type: 'string', enum: [...KINDS] }, proof: { type: 'string' }, complete: { type: 'boolean' },
          asOwnSight: { type: 'boolean' }, address: { type: 'string', enum: [...FORMS] }, otherGender: { type: 'string', enum: [...GENDERS] },
        },
        required: ['n', 'claim', 'kind', 'proof', 'complete', 'asOwnSight', 'address', 'otherGender'],
      },
    },
  },
  required: ['sentences'],
};

export interface JudgeInput {
  botName: string;
  /** Cosa ha appena detto l'altro: è una fonte per ciò che lo riguarda. */
  said: string;
  /** Le prime `personaCount` fonti descrivono il personaggio: solo loro reggono ciò che dice di sé. */
  sources: Source[];
  personaCount: number;
  address: Address;
  /** Il genere dell'altro, se si vede. */
  gender?: 'male' | 'female';
}

/** Frasi con problemi, dal giudizio del modello. Se il modello non risponde: nessun problema (non si taglia a caso). */
export async function judgeReply(llm: Llm, input: JudgeInput, content: string): Promise<{ sentences: Sentence[]; flags: Flag[] }> {
  const sentences = splitSentences(content);
  if (sentences.length === 0) return { sentences, flags: [] };
  const sources: Source[] = [...input.sources, ...(input.said.trim() ? [{ text: `[ciò che ha appena scritto l'altro] ${input.said.slice(0, 600)}` }] : [])];
  const system = [
    `Sei il revisore di una battuta di ${input.botName} in un gioco di ruolo. Hai le FONTI numerate (tutto ciò che il personaggio sa o ha sentito) e la BATTUTA di ${sentences.length} frasi numerate. Produci SOLO un JSON con ESATTAMENTE ${sentences.length} elementi, uno per frase numerata, nello stesso ordine e con lo stesso numero "n" (non spezzare una frase in più elementi). Compila i campi nell'ordine dato.`,
    '- "claim": ciò che la frase afferma, riscritto senza la cornice («ricordo che», «so che», «sono certa che», «l\'unica cosa che so è che»); vuoto se non afferma nulla.',
    '- "kind": "fatto" = afferma qualcosa di concreto su luoghi, persone, eventi, prezzi o ambiente, anche in negativo detto con certezza («nessuno è venuto», «non si è fatta vedere»), e anche una diagnosi o un parere detti con certezza; dire di ricordare o di sapere una cosa è affermare quella cosa. "sé" = afferma qualcosa di sé: nome, mestiere, ruolo, proprietà, passato. "altro" = tutto il resto: domande, offerte e inviti, il servire o consegnare ciò che si ha davanti (ecco la birra), ordini, convenevoli, gesti, opinioni, metafore, il dire di non sapere o di non ricordare, il negare di essere qualcosa («non sono il padrone»), e ciò che l\'altro ha appena detto di sé. Ciò che si ricava ovviamente dal mestiere e dalla situazione della persona (stare al bancone, servire, accogliere) e i modi di dire di cortesia non sono fatti nuovi: sono "altro".',
    '- "proof": le parole ESATTE copiate dalla fonte che contiene la claim, stringa vuota se nessuna fonte la contiene. Un tratto generale del carattere («conosci i pettegolezzi») non contiene un fatto preciso. Una domanda o una richiesta dell\'altro non contiene nessun fatto: se nomina una persona o un fatto, per questo non li conosci.',
    '- "complete": true solo se la fonte contiene TUTTO ciò che dice la claim (le stesse persone, gli stessi luoghi, lo stesso evento); false se ne copre solo una parte.',
    '- "asOwnSight": true se la frase dice di aver visto, sentito o vissuto di persona ciò che la fonte presenta come detto da altri.',
    '- "address": la forma con cui la frase si rivolge all\'altro ("tu", "voi", "Lei") oppure "nessuno" se non si rivolge a lui.',
    '- "otherGender": il genere con cui la frase si riferisce all\'altro (appellativi, aggettivi, participi, pronomi, anche nelle azioni) oppure "nessuno".',
  ].join('\n');
  const user = [
    '[FONTI]',
    ...sources.map((s, i) => `${i + 1}. ${s.hearsay ? '[detto da altri] ' : ''}${s.text.slice(0, 400)}`),
    '',
    '[BATTUTA]',
    ...sentences.map((s, i) => `${i + 1}. ${s.action ? '(azione) ' : ''}${s.text}`),
  ].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA, { temperature: 0, numPredict: 900 })) as { sentences?: unknown };
    const flags: Flag[] = [];
    for (const x of Array.isArray(raw.sentences) ? raw.sentences : []) {
      const j = (x ?? {}) as Record<string, unknown>;
      const n = typeof j['n'] === 'number' ? j['n'] : 0;
      const sentence = sentences[n - 1];
      if (!sentence) continue;
      const proof = typeof j['proof'] === 'string' ? norm(j['proof']) : '';
      // Una prova breve («il padrone») sta ovunque, anche nella domanda dell'altro: vale solo se è lunga o se è l'intera fonte.
      const source = proof.length >= 5 ? sources.find((x) => norm(x.text) === proof || (proof.length >= 12 && norm(x.text).includes(proof))) : undefined;
      const add = (reason: FlagReason) => flags.push({ sentence: n - 1, text: sentence.text, reason });
      const kind = j['kind'];
      // Chi cita come fonte una riga che non descrive il personaggio per una frase su di sé non ha una fonte: lo decide il codice.
      const selfOk = kind !== 'sé' || (source !== undefined && sources.indexOf(source) < input.personaCount);
      if ((kind === 'fatto' || kind === 'sé') && (!source || j['complete'] !== true || !selfOk)) add('invenzione');
      else if (source?.hearsay && j['asOwnSight'] === true) add('racconto-altrui');
      else if (typeof j['address'] === 'string' && j['address'] !== 'nessuno' && j['address'] !== input.address && (FORMS as readonly string[]).includes(j['address'])) add('registro');
      else if (input.gender && typeof j['otherGender'] === 'string' && j['otherGender'] !== 'nessuno' && j['otherGender'] !== (input.gender === 'male' ? 'maschile' : 'femminile')) add('genere');
    }
    return { sentences, flags };
  } catch {
    return { sentences, flags: [] };
  }
}

/** Il testo senza le frasi segnalate. */
export const withoutFlagged = (sentences: Sentence[], flags: Flag[]): string => joinSentences(sentences.filter((_, i) => !flags.some((f) => f.sentence === i)));

const WHY: Record<FlagReason, (input: JudgeInput) => string> = {
  invenzione: () => 'dice come fatti cose che non sai (non sono nella tua scheda né nella chat): di ciò che non sai dillo con le parole del tuo personaggio, senza aggiungere altro sull\'argomento, e passa a ciò che sai davvero (chi hai davanti, il tuo lavoro)',
  'racconto-altrui': () => 'riporta come visto di persona ciò che ti hanno solo detto: va detto che l\'hai sentito',
  registro: (i) => `non dà sempre del ${i.address} all'altro`,
  genere: (i) => `si riferisce all'altro al ${i.gender === 'male' ? 'femminile' : 'maschile'}, ma è ${i.gender === 'male' ? 'un uomo' : 'una donna'}`,
};

/** Correzione per la bozza successiva: dice cosa non va e in quali frasi, senza esempi. */
export function feedbackFor(input: JudgeInput, flags: Flag[]): string {
  const reasons = [...new Set(flags.map((f) => f.reason))];
  return `${reasons.map((r) => WHY[r](input)).join('; ')}. Frasi da rifare: ${flags.map((f) => `«${f.text}»`).join(' ')}. Scrivi di nuovo tutta la battuta.`;
}

/**
 * Bozza → giudizio → fino a `maxRewrites` riscritture con la correzione; si tiene la migliore (meno frasi segnalate).
 * Ultimo ripiego: togliere le frasi segnalate (meglio breve che falso).
 */
export async function refine(
  llm: Llm,
  input: JudgeInput,
  first: string,
  rewrite: (feedback: string) => Promise<string>,
  maxRewrites = 2,
): Promise<{ content: string; removed: string[]; flags: Flag[]; rewrites: number }> {
  let best = { content: first, ...(await judgeReply(llm, input, first)) };
  let rewrites = 0;
  while (best.flags.length > 0 && rewrites < maxRewrites) {
    rewrites++;
    const next = await rewrite(feedbackFor(input, best.flags));
    if (!next) break;
    const judged = await judgeReply(llm, input, next);
    if (judged.flags.length < best.flags.length) best = { content: next, ...judged };
  }
  if (best.flags.length === 0) return { content: best.content, removed: [], flags: [], rewrites };
  return { content: withoutFlagged(best.sentences, best.flags), removed: best.flags.map((f) => f.text), flags: best.flags, rewrites };
}
