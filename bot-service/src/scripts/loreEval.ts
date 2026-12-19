import { loadConfig } from '../config';
import { connectStore } from '../db';
import { OllamaEmbedder } from '../shared/embed';
import { rankLore } from '../world/lore';
import cases from '../../eval/lore-questions.json';

/**
 * Misura la soglia del lore: per ogni domanda, il coseno della sezione migliore. Le pertinenti devono stare SOPRA
 * la soglia e le fuori tema SOTTO. Da rifare se cambiano il modello di embedding o i documenti.
 *   npm run lore:eval
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const store = await connectStore(config.mongoUri);
  const embedder = new OllamaEmbedder(config.ollamaUrl, config.embedModel);
  const sections = await store.lore.find({}).toArray();
  if (sections.length === 0) throw new Error('Nessuna sezione di lore: premi «Aggiorna dalla sorgente» prima.');

  const top = async (q: string) => {
    const [v] = await embedder.embed([q]);
    return rankLore(sections, v!, 3);
  };

  const rel: { q: string; score: number; hit: boolean; got: string }[] = [];
  for (const c of cases.relevant) {
    const r = await top(c.q);
    const best = r[0]!;
    rel.push({ q: c.q, score: best.vectorScore, hit: `${best.title} ${best.heading}`.toLowerCase().includes(c.expect.toLowerCase()), got: `${best.title} › ${best.heading}` });
  }
  const off: { q: string; score: number; got: string }[] = [];
  for (const q of cases.offtopic) {
    const best = (await top(q))[0]!;
    off.push({ q, score: best.vectorScore, got: `${best.title} › ${best.heading}` });
  }

  const f = (n: number) => n.toFixed(3);
  console.log(`\nModello: ${config.embedModel} · ${sections.length} sezioni\n\nPERTINENTI (attesa la sezione giusta al 1° posto)`);
  for (const r of [...rel].sort((a, b) => a.score - b.score)) console.log(`  ${f(r.score)} ${r.hit ? '✓' : '✕ ha preso ' + r.got}  ${r.q}`);
  console.log('\nFUORI TEMA (devono stare sotto soglia)');
  for (const r of [...off].sort((a, b) => b.score - a.score)) console.log(`  ${f(r.score)}  ${r.q}  → ${r.got}`);

  const minRel = Math.min(...rel.map((r) => r.score));
  const maxOff = Math.max(...off.map((r) => r.score));
  console.log(`\nr@1 della sezione attesa: ${rel.filter((r) => r.hit).length}/${rel.length}`);
  console.log(`pertinenti: min ${f(minRel)} · fuori tema: max ${f(maxOff)}`);
  if (minRel > maxOff) console.log(`vuoto tra i gruppi: ${f(maxOff)} … ${f(minRel)} → soglia a metà: ${f((minRel + maxOff) / 2)}`);
  else {
    console.log(`I gruppi SI SOVRAPPONGONO (${f(minRel)} < ${f(maxOff)}): nessuna soglia li separa. Per ogni soglia:`);
    for (let t = Math.floor(maxOff * 20) / 20 - 0.1; t <= minRel + 0.1; t += 0.05) {
      console.log(`  soglia ${f(t)}: pertinenti perse ${rel.filter((r) => r.score < t).length}/${rel.length} · fuori tema ammessi ${off.filter((r) => r.score >= t).length}/${off.length}`);
    }
  }
  await store.client.close();
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
