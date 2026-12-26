import type { Llm } from '../../shared/ollama';

/**
 * LEGGERE: il modello classifica ciò che l'altro ha scritto, il codice decide cosa farne. Niente elenchi di parole:
 * «è la sua vita», «è una voce su altri», «è una richiesta a me», «è una confidenza» sono campi dello schema.
 */
export type About = 'self' | 'other' | 'world' | 'request';
export const ABOUT: readonly About[] = ['self', 'other', 'world', 'request'];

export interface Item {
  /** Parole esatte dal messaggio (verificate dal codice). */
  quote: string;
  /** La stessa informazione in una frase breve, in terza persona. */
  fact: string;
  about: About;
  confidential: boolean;
}
export interface Reading {
  items: Item[];
  /** Numeri (da 1) degli impegni aperti con ALTRI su cui il discorso offre un aggancio naturale per chiedere notizie. */
  touches: number[];
}
export interface OpenCommitment {
  about: string;
  /** Come l'ha chiesto chi l'ha chiesto (senza il suo nome): l'aggancio sta nei dettagli (il porto, il mestiere). Solo per questa lettura. */
  asked?: string;
  /** Chiesto da chi sta parlando adesso. */
  mine: boolean;
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object',
        properties: {
          quote: { type: 'string' }, fact: { type: 'string' },
          about: { type: 'string', enum: [...ABOUT] },
          confidential: { type: 'boolean' },
        },
        required: ['quote', 'fact', 'about', 'confidential'],
      },
    },
    touches: { type: 'array', items: { type: 'integer' } },
  },
  required: ['items', 'touches'],
};

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Un frammento ricopiato dal messaggio: le virgolette del modello non contano, le parole sì. */
export const isQuoted = (quote: unknown, text: string): quote is string => typeof quote === 'string' && norm(quote).length >= 8 && norm(text).includes(norm(quote));

export interface ReadInput { botName: string; otherName: string; playerText: string; open: OpenCommitment[] }

export async function readMessage(llm: Llm, input: ReadInput): Promise<Reading> {
  const { botName, otherName, playerText, open } = input;
  const system = [
    `Leggi il messaggio che ${otherName} ha scritto a ${botName} in una chat di gioco di ruolo. Estrai le informazioni che contiene, una per elemento. Produci SOLO un JSON.`,
    '- "quote": le parole ESATTE del messaggio che la contengono.',
    '- "fact": la stessa informazione in una frase breve, in terza persona.',
    `- "about": a chi o a cosa si riferisce. "self" = tutto ciò che appartiene alla vita di chi scrive: lui, la sua famiglia e i suoi cari, la sua casa, il suo lavoro e il suo datore di lavoro, il suo passato, i suoi problemi e bisogni, e ciò che sta cercando o per cui chiede aiuto, con i dettagli della sua richiesta (la persona che cerca, dove lavorava, da quanto manca); "other" = una terza persona che non fa parte della vita di chi scrive, riferita da lui come fatto, voce o cosa vista; "world" = un fatto verificabile su un luogo, un evento o una notizia, accaduto o visto fuori da questa conversazione; NON le impressioni e i giudizi di chi scrive su ciò che ha davanti (il locale, la bevanda, chi gli parla): quelli sono "self"; "request" = una richiesta, un'offerta o un ordine rivolti a ${botName}.`,
    '- "confidential": true SOLO se chi scrive chiede esplicitamente di non dirlo o lo presenta come un segreto.',
    'Una domanda non è un\'informazione: ciò che chi scrive chiede, o dà per presupposto chiedendolo («vi ho detto…?», «ricordate…?», «sapete come si chiama…?»), NON è un fatto su di lui né sul mondo. Estrai solo ciò che afferma.',
    '"touches": i numeri degli impegni aperti chiesti da ALTRI persone su cui questo discorso offre un aggancio naturale per chiedere notizie (parla del luogo, del mestiere, della gente o dei fatti a cui l\'impegno si riferisce), anche senza dare informazioni; lista vuota se nessuno. Un saluto o un\'ordinazione non sono un aggancio.',
    'Non inventare: se il messaggio non contiene informazioni, "items" è vuoto.',
  ].join('\n');
  const user = [
    '[IMPEGNI APERTI]',
    ...(open.length > 0 ? open.map((o, i) => `${i + 1}. ${o.about} (${o.mine ? 'chiesto da chi scrive ora' : 'chiesto da un\'altra persona'})${o.asked ? ` — come è stato chiesto: «${o.asked.slice(0, 300)}»` : ''}`) : ['(nessuno)']),
    '',
    '[MESSAGGIO]',
    playerText.slice(0, 1500),
  ].join('\n');

  try {
    const raw = (await llm.generateJson([{ role: 'system', content: system }, { role: 'user', content: user }], SCHEMA, { temperature: 0.1, numPredict: 700 })) as { items?: unknown; touches?: unknown };
    const items: Item[] = (Array.isArray(raw.items) ? raw.items : []).flatMap((x: unknown): Item[] => {
      const it = (x ?? {}) as Record<string, unknown>;
      if (!isQuoted(it['quote'], playerText) || typeof it['fact'] !== 'string' || it['fact'].trim().length < 4) return [];
      if (!(ABOUT as readonly unknown[]).includes(it['about'])) return [];
      return [{ quote: it['quote'].trim(), fact: it['fact'].trim().slice(0, 120), about: it['about'] as About, confidential: it['confidential'] === true }];
    });
    const touches = [...new Set((Array.isArray(raw.touches) ? raw.touches : []).filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= open.length && !open[n - 1]!.mine))];
    return { items, touches };
  } catch {
    return { items: [], touches: [] };
  }
}

/** Cosa se ne fa, deciso dal codice sui campi: la vita di chi parla resta suo rapporto, le voci sono solo su altri/mondo e non riservate. */
export const factsAboutOther = (r: Reading): string[] => r.items.filter((i) => i.about === 'self').map((i) => i.fact);
export const voicesOf = (r: Reading): Item[] => r.items.filter((i) => (i.about === 'other' || i.about === 'world') && !i.confidential && i.quote.split(/\s+/).length >= 4);
/** Indizi per un impegno: solo se il discorso ne tocca uno solo (con più impegni toccati non si indovina a chi servono). */
export const cluesOf = (r: Reading): { items: Item[]; promise: number } | null => (r.touches.length === 1 && voicesOf(r).length > 0 ? { items: voicesOf(r), promise: r.touches[0]! } : null);
