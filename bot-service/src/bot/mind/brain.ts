import type { Llm } from '../../shared/ollama';
import { appraiseIncoming } from '../psyche/appraise';
import { baseline } from '../eval/baseline';
import { botSchema } from '../config';
import { PSYCHE } from '../__tests__/fixtures';
import type { Brain, ReadOut } from '../eval/types';
import { cluesOf, factsAboutOther, readMessage, voicesOf } from './read';
import { commitmentsIn } from './remember';

/** Il cervello nuovo, pezzo per pezzo (fasi 1-3). Ciò che non è ancora migrato resta quello attuale. */
export function mindBrain(llm: Llm): Brain {
  const old = baseline(llm);
  return {
    name: 'nuovo',
    ground: (c, persona) => old.ground(c, persona),
    style: (c) => old.style(c),
    async read(c, persona): Promise<ReadOut> {
      const open = c.openPromises.map((p) => ({ about: p.about, ...(p.asked ? { asked: p.asked } : {}), mine: false }));
      const reading = await readMessage(llm, { botName: 'Barnaby Finch', otherName: c.playerName, playerText: c.player, open });
      const commitments = await commitmentsIn(llm, { botName: 'Barnaby Finch', otherName: c.playerName, playerText: c.player, reply: c.reply });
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
