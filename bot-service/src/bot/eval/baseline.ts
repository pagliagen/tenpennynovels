import { botSchema } from '../config';
import { appraiseIncoming } from '../psyche/appraise';
import { extractMemories, findHook } from '../psyche/promises';
import { removeUnsupported } from '../psyche/verify';
import { findIssues } from '../quality';
import { PSYCHE } from '../__tests__/fixtures';
import type { BotPromise } from '../psyche/types';
import type { Llm } from '../../shared/ollama';
import type { Brain, ReadOut } from './types';

const botOf = (persona: string) => botSchema.parse({ name: 'Barnaby Finch', characterId: 'bot1', locationId: 'loc1', persona, psyche: PSYCHE });

/** Il sistema com'è oggi (PR #233): verificatore a regole, estrazione con regex, difetti di registro a elenchi di parole. */
export function baseline(llm: Llm): Brain {
  return {
    name: 'attuale',
    async ground(c, persona) {
      const r = await removeUnsupported(llm, 'Barnaby Finch', c.text, [persona, ...c.known], c.said, [], [persona, ...c.known.filter((k) => /^(sua|suo|è|ha|gli|lavora)/i.test(k))]);
      return r.removed;
    },
    async read(c, persona): Promise<ReadOut> {
      const bot = botOf(persona);
      const ctx = { bot, history: [{ characterId: 'p', characterName: c.playerName, content: c.player }], otherName: c.playerName, previousOwn: [], knownText: '' } as never;
      const now = new Date();
      const open: BotPromise[] = c.openPromises.map((p, i) => ({ id: `o${i}`, botId: bot.characterId, playerId: 'altro', playerName: 'Altra', about: p.about, ...(p.asked ? { asked: p.asked } : {}), clues: [], createdAt: now }));
      const appraisal = await appraiseIncoming(llm, ctx, c.player, []);
      const learned = await extractMemories(llm, ctx, 'p', c.playerName, c.player, c.reply, open, [], now);
      const hook = open.length > 0 ? await findHook(llm, open, c.player, bot.name, [], []) : undefined;
      return {
        facts: Array.isArray(appraisal?.facts) ? appraisal.facts as string[] : [],
        voices: learned.heard.map((h) => h.quote),
        promises: learned.promises.filter((p) => p.playerId === 'p' && !open.some((o) => o.id === p.id)).map((p) => p.about),
        clues: learned.promises.flatMap((p) => (open.some((o) => o.id === p.id) ? p.clues.map((x) => x.quote) : [])),
        hook: !!hook,
        name: typeof appraisal?.introducedName === 'string' ? appraisal.introducedName : null,
      };
    },
    async style(c) {
      const issues = findIssues(c.text, [], '', undefined, c.gender ? { gender: c.gender } : {}).map((i) => i.type);
      return { register: issues.includes('register') ? 'bad' : 'ok', gender: issues.includes('gender') ? 'bad' : 'ok' };
    },
  };
}
