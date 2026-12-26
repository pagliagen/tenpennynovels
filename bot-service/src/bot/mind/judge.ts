import type { Llm } from '../../shared/ollama';
import { logger } from '../../shared/logger';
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

/**
 * La fonte che regge una prova. La prova è testo copiato: sta in UNA fonte, oppure è fatta di pezzi (separati da punteggiatura)
 * ciascuno copiato da una fonte («il cielo è sereno, ma fa freddo» da due righe). Una prova breve sta ovunque, anche nella domanda
 * dell'altro: vale solo se è lunga o se è l'intera fonte.
 */
export function proofSource(raw: unknown, sources: Source[]): Source | undefined {
  if (typeof raw !== 'string') return undefined;
  const proof = norm(raw);
  if (proof.length < 5) return undefined;
  const whole = sources.find((x) => norm(x.text) === proof || (proof.length >= 12 && norm(x.text).includes(proof)));
  if (whole || proof.length < 12) return whole;
  const pieces = raw.split(/[,;:.…]+/).map(norm).filter((x) => x.length > 0);
  if (pieces.length < 2) return undefined;
  // Il modello lega i pezzi con una congiunzione («…, ma fa freddo»): se il pezzo non c'è, si prova senza una parola breve per lato.
  const inSource = (piece: string): Source | undefined => sources.find((x) => norm(x.text) === piece || (piece.length >= 5 && norm(x.text).includes(piece)));
  const trimmed = (piece: string): string => { const w = piece.split(' '); if (w.length > 2 && w[0]!.length <= 3) w.shift(); if (w.length > 2 && w[w.length - 1]!.length <= 3) w.pop(); return w.join(' '); };
  const found = pieces.map((piece) => inSource(piece) ?? inSource(trimmed(piece)));
  return found.every((x) => x) ? found[0] : undefined;
}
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
          asOwnSight: { type: 'boolean' },
        },
        required: ['n', 'claim', 'kind', 'proof', 'complete', 'asOwnSight'],
      },
    },
  },
  required: ['sentences'],
};

export interface JudgeInput {
  botName: string;
  sources: Source[];
  address: Address;
  /** Il genere dell'altro, se si vede. */
  gender?: 'male' | 'female';
}

/** Frasi con problemi, dal giudizio del modello. Se il modello non risponde: nessun problema (non si taglia a caso). */
export async function judgeReply(llm: Llm, input: JudgeInput, content: string, attempt = 1): Promise<{ sentences: Sentence[]; flags: Flag[]; failed?: true }> {
  const sentences = splitSentences(content);
  if (sentences.length === 0) return { sentences, flags: [] };
  const sources: Source[] = input.sources;
  const system = [
    `Sei il revisore di una battuta di ${input.botName} in un gioco di ruolo. Hai le FONTI numerate (tutto ciò che il personaggio sa o ha sentito) e la BATTUTA di ${sentences.length} frasi numerate. Produci SOLO un JSON con ESATTAMENTE ${sentences.length} elementi, uno per frase numerata, nello stesso ordine e con lo stesso numero "n" (non spezzare una frase in più elementi). Compila i campi nell'ordine dato.`,
    '- "claim": ciò che la frase afferma, riscritto senza la cornice («ricordo che», «so che», «sono certa che», «l\'unica cosa che so è che»); vuoto se non afferma nulla.',
    '- "kind": "fatto" = afferma qualcosa di concreto su luoghi, persone, eventi, prezzi o ambiente, anche in negativo detto con certezza («nessuno è venuto», «non si è fatta vedere»), e anche una diagnosi o un parere detti con certezza; dire di ricordare, sapere, aver sentito o riconosciuto una cosa («mi suona familiare», «c\'è chi dice», «si sente dire») è affermare che quella cosa esiste o è vera. "sé" = afferma qualcosa di sé: nome, mestiere, ruolo, proprietà, passato. "altro" = tutto il resto: domande, offerte e inviti, il servire o consegnare ciò che si ha davanti (ecco la birra), ordini, convenevoli, gesti, opinioni, metafore, il dire di non sapere o di non ricordare (anche seguito da un fatto negativo con la riserva: «non che io sappia, nessuno è venuto»), il negare di essere qualcosa («non sono il padrone»), e il riprendere ciò che l\'altro ha appena detto di sé (le fonti [dell\'altro]). Ciò che si ricava ovviamente dal mestiere e dalla situazione della persona (stare al bancone, servire, accogliere) e i modi di dire di cortesia non sono fatti nuovi: sono "altro".',
    '- "proof": per i "fatto": le parole ESATTE copiate dalla fonte che contiene la claim, stringa vuota se nessuna fonte la contiene. Un tratto generale del carattere («conosci i pettegolezzi») non contiene un fatto preciso. Ciò che l\'altro ha scritto non è una fonte: una sua domanda o richiesta non contiene nessun fatto, e se nomina una persona o un luogo, per questo non li conosci. Per i "sé" può restare vuota.',
    '- "complete": per i "fatto": true solo se la fonte contiene TUTTO ciò che dice la claim (le stesse persone, gli stessi luoghi, lo stesso evento), false se ne copre solo una parte. Per i "sé": true se la persona lo dice, lo implica ovviamente dal suo mestiere o dalla situazione (servire i clienti per un barista, tenere in ordine il banco) oppure è la negazione di un ruolo che non ha («non sono il padrone»); false se aggiunge un fatto NUOVO su di sé (un ruolo, una proprietà, un passato, una famiglia, un\'origine, un\'abilità) che la persona non dice.',
    '- "asOwnSight": true SOLO se chi parla (io) è il soggetto dell\'esperienza e la presenta come sua («ho visto…», «ho sentito con le mie orecchie…») mentre la fonte la presenta come detta da altri; false se la frase attribuisce l\'esperienza ad altri («un avventore ha visto…», «mi hanno riferito…», «si dice…», «uno dice che…»).',
  ].join('\n');
  const user = [
    '[FONTI]',
    ...sources.map((s, i) => `${i + 1}. ${s.hearsay ? '[detto da altri] ' : ''}${s.text.slice(0, 400)}`),
    '',
    '[BATTUTA]',
    ...sentences.map((s, i) => `${i + 1}. ${s.action ? '(azione) ' : ''}${s.text}`),
  ].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA, { temperature: 0, numPredict: Math.min(6000, 250 + 120 * sentences.length) })) as { sentences?: unknown };
    const flags: Flag[] = [];
    for (const x of Array.isArray(raw.sentences) ? raw.sentences : []) {
      const j = (x ?? {}) as Record<string, unknown>;
      const n = typeof j['n'] === 'number' ? j['n'] : 0;
      const sentence = sentences[n - 1];
      if (!sentence) continue;
      // Una prova breve («il padrone») sta ovunque, anche nella domanda dell'altro: vale solo se è lunga o se è l'intera fonte.
      const source = proofSource(j['proof'], sources);
      const add = (reason: FlagReason) => flags.push({ sentence: n - 1, text: sentence.text, reason });
      const kind = j['kind'];
      // Chi cita come fonte una riga che non descrive il personaggio per una frase su di sé non ha una fonte: lo decide il codice.
      // Un fatto sul mondo ha bisogno di una prova copiata; ciò che si dice di sé conta solo se aggiunge qualcosa che la persona non dice.
      if (kind === 'fatto' ? !source || j['complete'] !== true : kind === 'sé' && j['complete'] !== true) add('invenzione');
      else if (source?.hearsay && j['asOwnSight'] === true) add('racconto-altrui');
    }
    // Forma e genere solo se ci sono (con più forme possibili, per un ospite senza aspetto il genere non si controlla).
    const form = await judgeForm(llm, input, sentences);
    return { sentences, flags: [...flags, ...form.filter((f) => !flags.some((x) => x.sentence === f.sentence))].sort((a, b) => a.sentence - b.sentence) };
  } catch (e) {
    // Un giudizio che non arriva (JSON troncato o rotto) NON è «nessun problema»: si riprova una volta, poi lo si segnala.
    if (attempt < 2) return judgeReply(llm, input, content, attempt + 1);
    logger.warn('Giudizio della battuta non riuscito', { error: e instanceof Error ? e.message : String(e) });
    return { sentences, flags: [], failed: true };
  }
}

const FORM_SCHEMA = {
  type: 'object',
  properties: { sentences: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer' }, address: { type: 'string', enum: [...FORMS] }, otherGender: { type: 'string', enum: [...GENDERS] } }, required: ['n', 'address', 'otherGender'] } } },
  required: ['sentences'],
};

/**
 * Forma di cortesia e genere, in una chiamata a parte: dentro il giudizio sui fatti, con il resto da fare, il modello sbagliava
 * l'una e l'altro (un «si accomodi» letto come tu, un «benvenuto» per una donna non visto).
 */
export async function judgeForm(llm: Llm, input: JudgeInput, sentences: Sentence[]): Promise<Flag[]> {
  if (sentences.length === 0) return [];
  const system = [
    `Per ogni frase numerata di una battuta di ${input.botName}, che parla con un\'altra persona, indica due cose. Produci SOLO un JSON con ESATTAMENTE ${sentences.length} elementi, uno per frase, con lo stesso numero "n".`,
    '- "address": la forma con cui la frase si rivolge all\'altro, guardando i verbi, i pronomi e gli imperativi rivolti a lui: "tu" = seconda persona singolare (ti porto, siediti, vieni, dimmi, cerca); "voi" = seconda persona plurale (vi porto, sedetevi, venite, ditemi); "Lei" = terza persona di cortesia (le porto, si accomodi, venga, mi dica, cerchi, la prego, \'a Lei\'). "nessuno" se la frase non si rivolge a lui o non ha nessuna di queste forme (saluti semplici, azioni, frasi su di sé o sul mondo).',
    '- "otherGender": il genere con cui la frase si riferisce all\'altro persona (appellativi come signore/signora, benvenuto/benvenuta, aggettivi, participi e pronomi lui/lei/lo/la, anche nelle azioni in terza persona); il pronome di cortesia «Lei/Le» rivolto a chiunque NON indica il genere, "maschile", "femminile" o "nessuno".',
  ].join('\n');
  const user = ['[BATTUTA]', ...sentences.map((s, i) => `${i + 1}. ${s.action ? '(azione) ' : ''}${s.text}`)].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], FORM_SCHEMA, { temperature: 0, numPredict: 120 + 40 * sentences.length })) as { sentences?: unknown };
    const flags: Flag[] = [];
    for (const x of Array.isArray(raw.sentences) ? raw.sentences : []) {
      const j = (x ?? {}) as Record<string, unknown>;
      const n = typeof j['n'] === 'number' ? j['n'] : 0;
      const sentence = sentences[n - 1];
      if (!sentence) continue;
      if (typeof j['address'] === 'string' && j['address'] !== 'nessuno' && j['address'] !== input.address && (FORMS as readonly string[]).includes(j['address'])) flags.push({ sentence: n - 1, text: sentence.text, reason: 'registro' });
      else if (input.gender && typeof j['otherGender'] === 'string' && j['otherGender'] !== 'nessuno' && j['otherGender'] !== (input.gender === 'male' ? 'maschile' : 'femminile')) flags.push({ sentence: n - 1, text: sentence.text, reason: 'genere' });
    }
    return flags;
  } catch (e) {
    logger.warn('Controllo di forma e genere non riuscito', { error: e instanceof Error ? e.message : String(e) });
    return [];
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
): Promise<{ content: string; removed: string[]; flags: Flag[]; rewrites: number; unjudged: boolean }> {
  let best = { content: first, ...(await judgeReply(llm, input, first)) };
  let rewrites = 0;
  const unjudged = !!best.failed;
  while (best.flags.length > 0 && rewrites < maxRewrites) {
    rewrites++;
    const next = await rewrite(feedbackFor(input, best.flags));
    if (!next) break;
    const judged = await judgeReply(llm, input, next);
    if (judged.flags.length < best.flags.length) best = { content: next, ...judged };
  }
  if (best.flags.length === 0) return { content: best.content, removed: [], flags: [], rewrites, unjudged };
  return { content: withoutFlagged(best.sentences, best.flags), removed: best.flags.map((f) => f.text), flags: best.flags, rewrites, unjudged };
}
