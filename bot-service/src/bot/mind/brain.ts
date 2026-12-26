import type { Llm } from '../../shared/ollama';
import { appraiseIncoming } from '../psyche/appraise';
import { botSchema } from '../config';
import { PSYCHE } from '../__tests__/fixtures';
import type { Brain, ReadOut } from '../eval/types';
import { cluesOf, factsAboutOther, readMessage, voicesOf } from './read';
import { commitmentsIn } from './remember';
import { judgeReply, type Source } from './judge';
import { splitSentences } from '../psyche/verify';

/** Il cervello nuovo, pezzo per pezzo (fasi 1-3). Ciò che non è ancora migrato resta quello attuale. */
export function mindBrain(llm: Llm): Brain {
  return {
    name: 'nuovo',
    async ground(c, persona) {
      // Le fonti sono le frasi della persona e ciò che il bot sa oltre; ciò che l'altro ha detto lo aggiunge il giudice.
      const reading = await readMessage(llm, { botName: 'Barnaby Finch', otherName: 'chi ti parla', playerText: c.said, open: [] });
      const sources: Source[] = [...splitSentences(persona).map((x) => ({ text: x.text })), ...c.known.map((text) => ({ text })), ...(c.heard ?? []).map((text) => ({ text, hearsay: true })), ...factsAboutOther(reading).map((text) => ({ text: `[dell'altro] ${text}` }))];
      const { flags } = await judgeReply(llm, { botName: 'Barnaby Finch', sources, address: 'Lei' }, c.text);
      return flags.filter((f) => f.reason === 'invenzione' || f.reason === 'racconto-altrui').map((f) => f.text);
    },
    async style(c) {
      const { flags } = await judgeReply(llm, { botName: 'Barnaby Finch', sources: [], address: c.address, ...(c.gender ? { gender: c.gender } : {}) }, c.text);
      return { register: flags.some((f) => f.reason === 'registro') ? 'bad' : 'ok', gender: flags.some((f) => f.reason === 'genere') ? 'bad' : 'ok' };
    },
    async read(c, persona): Promise<ReadOut> {
      const open = c.openPromises.map((p) => ({ about: p.about, ...(p.asked ? { asked: p.asked } : {}), mine: false }));
      const reading = await readMessage(llm, { botName: 'Barnaby Finch', otherName: c.playerName, playerText: c.player, open });
      const commitments = await commitmentsIn(llm, { botName: 'Barnaby Finch', otherName: c.playerName, playerText: c.player, reply: c.reply, open: c.openPromises.map((o) => o.about) });
      // Il nome presentato resta al classificatore di eventi già esistente (non ha liste di parole).
      const bot = botSchema.parse({ name: 'Barnaby Finch', characterId: 'bot1', locationId: 'loc1', persona, psyche: PSYCHE });
      const appraisal = await appraiseIncoming(llm, { bot, history: [{ characterId: 'p', characterName: c.playerName, content: c.player }], otherName: c.playerName, previousOwn: [], knownText: '' } as never, c.player, []);
      return {
        facts: factsAboutOther(reading),
        voices: voicesOf(reading).map((i) => i.quote),
        promises: commitments.map((p) => p.about),
        clues: (cluesOf(reading)?.items ?? []).map((i) => i.quote),
        hook: reading.touches.length > 0,
        name: typeof appraisal?.introducedName === 'string' ? appraisal.introducedName : null,
      };
    },
  };
}
