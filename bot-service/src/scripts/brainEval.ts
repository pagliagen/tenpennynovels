/**
 * Misura il «cervello» del bot sull'insieme fisso di casi (`src/bot/eval/cases.json`). Serve Ollama, non Mongo.
 * `npm run brain:eval -- [--brain attuale|nuovo] [--set tune|holdout|all] [--kind ground|read|style] [--runs N] [-v]`
 * Taratura: si guarda il dettaglio dei casi `tune`; l'`holdout` si legge solo come totale (se ne vede il dettaglio solo con -v).
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { OllamaClient } from '../shared/ollama';
import { baseline } from '../bot/eval/baseline';
import { judgeGround, judgeRead, judgeStyle, type Brain, type EvalFile } from '../bot/eval/types';

/** Il cervello nuovo (fasi 1-3): indirizzo in una variabile perché il modulo nasce a fase avanzata. */
const NEW_BRAIN = '../bot/mind/brain';
const arg = (name: string, def: string): string => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? (process.argv[i + 1] ?? def) : def; };

(async () => {
  const config = loadConfig();
  const llm = new OllamaClient(config.ollamaUrl, config.model);
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../bot/eval/cases.json'), 'utf8')) as EvalFile;
  const which = arg('brain', 'attuale');
  const brain: Brain = which === 'attuale' ? baseline(llm) : (await import(NEW_BRAIN as string) as { mindBrain: (l: OllamaClient) => Brain }).mindBrain(llm);
  const set = arg('set', 'all'); const kind = arg('kind', 'all'); const runs = Number(arg('runs', '1')); const verbose = process.argv.includes('-v');
  const totals = new Map<string, { ok: number; n: number }>();
  const started = Date.now();
  for (const c of file.cases) {
    if ((set !== 'all' && c.set !== set) || (kind !== 'all' && c.kind !== kind)) continue;
    const results: string[][] = [];
    for (let i = 0; i < runs; i++) {
      try {
        results.push(c.kind === 'ground' ? judgeGround(c, await brain.ground(c, c.persona ?? file.persona))
          : c.kind === 'read' ? judgeRead(c, await brain.read(c, c.persona ?? file.persona))
          : judgeStyle(c, await brain.style(c)));
      } catch (e) { results.push([`errore: ${e instanceof Error ? e.message : e}`]); }
    }
    for (const bad of results) {
      const key = `${c.kind}/${c.set}`; const t = totals.get(key) ?? { ok: 0, n: 0 };
      t.n++; if (bad.length === 0) t.ok++; totals.set(key, t);
    }
    const failed = results.filter((r) => r.length > 0);
    if (failed.length > 0 && (c.set === 'tune' || verbose)) console.log(`✗ ${c.id} (${failed.length}/${runs}) ${failed[0]!.join('; ')}`);
  }
  console.log(`\n${brain.name} · ${Math.round((Date.now() - started) / 1000)} s`);
  let ok = 0, n = 0;
  for (const [k, t] of [...totals].sort()) { console.log(`${k.padEnd(16)} ${t.ok}/${t.n}`); ok += t.ok; n += t.n; }
  console.log(`${'totale'.padEnd(16)} ${ok}/${n}`);
})().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
