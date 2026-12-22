import type { Llm } from '../../shared/ollama';
import { formatTranscript, replyTokens, situationBlock, wordRange } from '../prompt';
import type { TurnContext } from './types';

/**
 * Riscrittura di contenuto: corregge i problemi indicati dal critico mantenendo
 * personaggio, tono e lunghezza. Diversa dallo step di formato, che non deve
 * cambiare il significato.
 */
export async function rewriteReply(llm: Llm, ctx: TurnContext, draft: string, problems: string[]): Promise<string> {
  const { bot, history } = ctx;
  const system = [
    `Sei ${bot.name}. ${bot.persona}`,
    '',
    'Hai scritto una battuta per la chat, ma un revisore ha trovato questi problemi:',
    ...problems.map((p) => `- ${p}`),
    '',
    'Riscrivi la battuta correggendoli. Mantieni il tuo carattere, il tono e la stessa lunghezza. Non aggiungere persone, nomi o eventi nuovi. Rispondi SOLO con la battuta riscritta.',
  ].join('\n');

  const user = [
    '[Chat recente]',
    formatTranscript(history),
    ...situationBlock(history),
    '',
    '[La tua battuta da correggere]',
    draft,
  ].join('\n');

  return llm.generate(
    [{ role: 'system', content: system }, { role: 'user', content: user }],
    { temperature: 0.5, numPredict: replyTokens(bot.maxChars) },
  );
}

/** Porta una battuta alla lunghezza voluta (e corregge intanto gli altri difetti elencati): qui aggiungere testo è il compito. */
export async function resizeReply(llm: Llm, ctx: TurnContext, draft: string, feedback: string): Promise<string> {
  const { bot, history } = ctx;
  const system = [
    `Sei ${bot.name}. ${bot.persona}`,
    ...(ctx.psycheLines.length > 0 ? ['', ...ctx.psycheLines] : []),
    '',
    `Riscrivi la tua battuta perché sia lunga fra ${bot.minChars} e ${bot.maxChars} caratteri (circa ${wordRange(bot.minChars, bot.maxChars)} parole), in un unico paragrafo.`,
    `Da correggere: ${feedback}`,
    'Tieni ciò che hai già detto. Almeno metà della battuta sono parole dette ad alta voce: per allungare parla di più (domande, opinioni, qualcosa di te o del tuo mestiere), per accorciare togli soprattutto le azioni superflue.',
    'Le azioni tra *asterischi* in terza persona, le parole in prima. Non aggiungere persone, nomi, luoghi, eventi o meteo nuovi, né voci, indizi o cose che diresti di aver visto o sentito e che non ci sono già, non decidere azioni o parole dell\'altro. Rispondi SOLO con la battuta riscritta.',
  ].join('\n');
  const user = ['[Chat recente]', formatTranscript(history), ...situationBlock(history), '', '[La tua battuta]', draft].join('\n');
  return llm.generate([{ role: 'system', content: system }, { role: 'user', content: user }], { temperature: 0.5, numPredict: replyTokens(bot.maxChars) });
}
