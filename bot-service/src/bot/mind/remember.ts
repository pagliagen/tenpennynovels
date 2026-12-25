import type { Llm } from '../../shared/ollama';
import { splitSentences } from '../psyche/verify';
import { isQuoted } from './read';

/**
 * RICORDARE gli impegni presi dal bot nella sua risposta. Il modello li classifica per genere (impegno / servizio / consiglio):
 * è il campo `kind` a distinguere «terrò le orecchie aperte» da «ecco la birra», non una regex sui verbi al futuro.
 */
export interface Commitment { quote: string; about: string }

const KINDS = ['impegno', 'servizio', 'consiglio', 'altro'] as const;
const SCHEMA = {
  type: 'object',
  properties: {
    promises: {
      type: 'array', maxItems: 2,
      items: {
        type: 'object',
        properties: { quote: { type: 'string' }, about: { type: 'string' }, subject: { type: 'string' }, kind: { type: 'string', enum: [...KINDS] }, repeats: { type: 'integer' } },
        required: ['quote', 'about', 'subject', 'kind', 'repeats'],
      },
    },
  },
  required: ['promises'],
};
const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface RememberInput {
  botName: string; otherName: string; playerText: string; reply: string;
  /** Gli impegni già presi con questa persona (numerati da 1): una risposta che li ripete non ne crea uno nuovo. */
  open?: string[];
}

export async function commitmentsIn(llm: Llm, input: RememberInput): Promise<Commitment[]> {
  const { botName, otherName, playerText } = input;
  const open = input.open ?? [];
  // Un impegno si prende a parole: le azioni tra asterischi («prende nota») sono racconto, non promesse.
  const reply = splitSentences(input.reply).filter((x) => !x.action).map((x) => x.text).join(' ');
  if (!reply) return [];
  const system = [
    `Leggi la risposta di ${botName} a ${otherName} in un gioco di ruolo e trova le frasi in cui ${botName} promette o si offre di fare qualcosa. Produci SOLO un JSON.`,
    '- "quote": le parole ESATTE della risposta.',
    '- "kind": "impegno" = un\'azione futura a favore dell\'altro che richiede tempo (cercare notizie, procurare, avvisare, tenere da parte, farsi vivo); "servizio" = ciò che fa subito (servire, versare, consegnare, rispondere); "consiglio" = un suggerimento o un invito all\'altro; "altro".',
    `- "about": se è un impegno, la promessa in una frase completa. "subject": la persona o la cosa precisa su cui ${otherName} chiede notizie o aiuto, con il suo NOME PROPRIO come l'ha scritto ${otherName} (se non c'è un nome, la sua descrizione; stringa vuota se non c'è nulla).`,
    '- "repeats": se l\'impegno ripete uno già preso (vedi [IMPEGNI GIÀ PRESI]) il suo numero, altrimenti 0.',
    'Lista vuota se non ci sono promesse. Non contare ciò che dice di non sapere.',
  ].join('\n');
  const user = [...(open.length > 0 ? ['[IMPEGNI GIÀ PRESI]', ...open.map((o, i) => `${i + 1}. ${o}`), ''] : []), `[MESSAGGIO DI ${otherName.toUpperCase()}]`, playerText.slice(0, 1200), '', `[RISPOSTA DI ${botName.toUpperCase()}]`, reply.slice(0, 1500)].join('\n');
  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA, { temperature: 0.1, numPredict: 400 })) as { promises?: unknown };
    for (const x of Array.isArray(raw.promises) ? raw.promises : []) {
      const p = (x ?? {}) as Record<string, unknown>;
      const repeats = Number.isInteger(p['repeats']) ? (p['repeats'] as number) : 0;
      if (repeats >= 1 && repeats <= open.length) continue;
      if (p['kind'] !== 'impegno' || !isQuoted(p['quote'], reply) || typeof p['about'] !== 'string' || p['about'].trim().length < 10) continue;
      let about = p['about'].trim().slice(0, 300);
      // Il modello si aggancia alla frase della promessa e perde chi è cercato: il soggetto lo rimette il codice, solo se l'altro l'ha scritto davvero.
      const subject = typeof p['subject'] === 'string' ? p['subject'].trim() : '';
      if (subject.length >= 3 && subject.length <= 60 && norm(playerText).includes(norm(subject)) && !norm(about).includes(norm(subject))) {
        about = `${about.replace(/[.\s]+$/, '')}, a proposito di ${subject}.`.slice(0, 300);
      }
      return [{ quote: p['quote'].trim(), about }];
    }
    return [];
  } catch {
    return [];
  }
}
