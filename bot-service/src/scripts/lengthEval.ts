/**
 * Misura quanto sono lunghe le battute vere del primo bot (memoria finta: non scrive conversazioni né rapporti).
 * Si rifà cambiando modello, prompt o intervallo nella scheda. `npm run length:eval`.
 */
import 'dotenv/config';
import { loadConfig } from '../config';
import { connectStore } from '../db';
import { toConfig } from '../chat/bots';
import { SettingsRepo } from '../chat/settings';
import { respond } from '../bot/responder';
import { MemoryStore } from '../bot/psyche/store';
import { lengthGap } from '../bot/quality';
import type { HistoryLine } from '../bot/prompt';
import { OllamaClient } from '../shared/ollama';
import { OllamaEmbedder } from '../shared/embed';
import { LocalWorld } from '../world/localWorld';
import { WeatherSource } from '../world/weather';

const LINES = [
  'Buonasera.',
  'Una birra, per favore.',
  '*si siede al banco e posa il cappello* Giornata lunga?',
  'Sto cercando mio fratello. È sparito da tre giorni, lavorava giù al porto.',
  'Non ho molti soldi con me. Posso pagarvi domani?',
  'Che ne pensate di quello che si dice in giro in questi giorni?',
  '*guarda la porta, nervoso* Se qualcuno chiede di me, non mi avete visto.',
  'Arrivederci.',
];

(async () => {
  const config = loadConfig();
  const store = await connectStore(config.mongoUri);
  const [doc] = await store.bots.find({}).limit(1).toArray();
  if (!doc) throw new Error('Nessun bot nel database: creane uno dal sito.');
  const bot = toConfig(doc);
  const settings = await new SettingsRepo(store).get();
  const model = settings.model ?? config.model;
  const llm = new OllamaClient(config.ollamaUrl, model);
  const world = new LocalWorld(store, new OllamaEmbedder(config.ollamaUrl, config.embedModel), new WeatherSource(false));
  const memory = new MemoryStore();
  const history: HistoryLine[] = [];
  let inRange = 0;
  console.log(`bot ${bot.name}, modello ${model}, intervallo ${bot.minChars}-${bot.maxChars}`);
  // Una conversazione sola, così la storia si allunga come nella chat vera.
  for (const content of LINES) {
    history.push({ characterId: 'prova', characterName: "Visitatore", content });
    const started = Date.now();
    const result = await respond(bot, history, { llm, store: memory, world, pipeline: settings.pipeline });
    if (!result) { console.log(`— nessuna risposta a «${content}»`); continue; }
    history.push({ characterId: bot.characterId, characterName: bot.name, content: result.content });
    if (lengthGap(result.content, bot) === 0) inRange++;
    const steps = result.debug.steps.map((s) => s.step).join(',');
    console.log(`\n> ${content}\n[${result.content.length} car · parlato ${Math.round(100 * result.content.replace(/\*[^*]*\*/g, '').trim().length / result.content.length)}% · ${Math.round((Date.now() - started) / 1000)} s · difetti: ${result.debug.issues.join(',') || 'nessuno'} · ${steps}]\n${result.content}`);
  }
  console.log(`\nnell'intervallo: ${inRange}/${LINES.length}`);
  await store.client.close();
})().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
