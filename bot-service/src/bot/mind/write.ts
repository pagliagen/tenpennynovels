import type { Llm } from '../../shared/ollama';
import type { BotConfig } from '../config';
import { formatTranscript, sanitizeReply, situationBlock, trimOwnLines, type HistoryLine } from '../prompt';

/** Tetto di sicurezza, non una misura: la lunghezza nasce dal personaggio (un laconico è breve). */
const MAX_TOKENS = 700;

/**
 * La scheda del momento: chi sei, come ti senti, chi hai davanti (con il registro e il genere già decisi dal codice), cosa
 * ricordi e sai, cosa hai promesso. Le sezioni le compone `psyche/blocks.ts` e `address.ts`; qui si aggiungono i principi.
 */
export function buildBrief(input: { persona: string; sections: string[]; address: string[]; promised: string[] }): string {
  return [
    input.persona,
    '',
    ...input.sections,
    '',
    '--- COME TI RIVOLGI A LUI ---',
    ...input.address,
    ...(input.promised.length > 0 ? ['', '--- COSA HAI PROMESSO E SENTITO ---', ...input.promised] : []),
    '',
    '--- PRINCIPI ---',
    'Sei in una chat di gioco di ruolo nella Londra vittoriana (1880-1900): questo è il tuo mondo reale; valuta e riferimenti dell\'epoca.',
    '1. Rispondi come risponderebbe questo personaggio, con questo umore, a questa persona, con la memoria che ha di lei. Lunghezza e tono vengono da chi sei: non c\'è una misura fissa.',
    '2. Formato: le azioni in TERZA persona tra *asterischi*, le parole dette in PRIMA persona, senza virgolette. Italiano semplice e corretto.',
    '3. Rispondi a ciò che è stato detto o fatto adesso. Non decidere ciò che fa o dice l\'altro e non fargli mai del male fisico: puoi minacciare a parole, cacciare, voltare le spalle.',
    '4. Sai solo ciò che sta in questa scheda e nella chat. Se ti chiedono di ciò che non sai, dillo con le parole del personaggio o fa\' una domanda: niente voci, testimoni, piste, dettagli del locale o dell\'ambiente che nessuno ha detto. Di te vale solo ciò che dice la tua persona.',
    '5. Non ripetere frasi o gesti già usati nei messaggi precedenti. Mai meta-commenti né riferimenti a essere un\'IA o a regole di gioco.',
  ].join('\n');
}

export interface WriteInput {
  bot: BotConfig;
  history: HistoryLine[];
  brief: string;
  /** Cosa correggere rispetto alla bozza precedente (dal giudice). */
  feedback?: string;
}

export async function writeReply(llm: Llm, input: WriteInput): Promise<string> {
  const { bot, brief, feedback } = input;
  const history = trimOwnLines(input.history, bot.characterId);
  const user = [
    '[Chat recente]',
    formatTranscript(history),
    ...situationBlock(history),
    ...(feedback ? ['', `[Correzione della bozza precedente] ${feedback}`] : []),
    '',
    `Scrivi la prossima battuta di ${bot.name}. Solo il testo del messaggio, senza il tuo nome davanti.`,
  ].join('\n');
  const raw = await llm.generate([{ role: 'system', content: brief }, { role: 'user', content: user }], { temperature: bot.temperature, numPredict: MAX_TOKENS });
  return sanitizeReply(raw, bot.name);
}
