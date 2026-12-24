/**
 * Misura il controllo di coerenza dei personaggi su casi inventati (`cases.json`), con uno o più modelli OpenRouter.
 *
 *   npx tsx src/features/characterReview/eval/run.ts --models google/gemini-3.5-flash-lite,... [--runs 2] [--only f01,c02] [--no-holdout]
 *
 * Legge OPENROUTER_API_KEY dal `.env` della radice. Script a mano: costa credito. Asserzioni solo su campi strutturati
 * (campo, categoria, citazione verificata), mai regex sul testo del modello. I casi `holdout` non si guardano quando si tara il prompt.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildDossier, type ReviewInput } from '../utils/dossier';
import { parseReview, type Finding } from '../utils/findings';
import { buildReviewPrompt, REVIEW_SCHEMA } from '../utils/prompts';

interface Expect { field: string; category: string; words: string[] }
interface Case { id: string; kind: 'clean' | 'flaw'; flaw?: string; holdout?: boolean; input: ReviewInput; expect?: Expect[] }

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

function loadKey(): string {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  const env = readFileSync(path.resolve(__dirname, '../../../../../../.env'), 'utf8');
  const m = env.match(/^OPENROUTER_API_KEY=(.+)$/m);
  if (!m?.[1]) throw new Error('OPENROUTER_API_KEY mancante');
  return m[1].trim();
}

const GAME_YEAR = new Date().getFullYear() - 132;

async function call(model: string, key: string, system: string, user: string): Promise<{ json: unknown; ms: number; cost: number; tokens: number }> {
  const t0 = Date.now();
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({
      model, temperature: 0, max_tokens: Number(arg('max-tokens') ?? 2500),
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      response_format: { type: 'json_schema', json_schema: { name: 'risposta', strict: true, schema: REVIEW_SCHEMA } },
      provider: flag('loose') ? { data_collection: 'deny' } : { require_parameters: true, data_collection: 'deny' },
      ...(flag('loose') ? {} : { reasoning: { exclude: true } }),
      usage: { include: true },
    }),
  });
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { cost?: number; total_tokens?: number }; error?: { message?: string } };
  if (!res.ok || body.error) throw new Error(`${res.status} ${body.error?.message ?? ''}`.trim());
  const text = body.choices?.[0]?.message?.content ?? '';
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  return { json: JSON.parse(s >= 0 ? text.slice(s, e + 1) : text), ms: Date.now() - t0, cost: body.usage?.cost ?? 0, tokens: body.usage?.total_tokens ?? 0 };
}

const norm = (s: string): string => s.toLowerCase();
const hits = (f: Finding, e: Expect): boolean => f.field === e.field && e.words.some((w) => norm(f.quote).includes(norm(w)));

async function main(): Promise<void> {
  const key = loadKey();
  const models = (arg('models') ?? '').split(',').filter(Boolean);
  if (models.length === 0) throw new Error('--models obbligatorio');
  const runs = Number(arg('runs') ?? 1);
  const only = arg('only')?.split(',');
  const all = (JSON.parse(readFileSync(path.join(__dirname, 'cases.json'), 'utf8')) as { cases: Case[] }).cases;
  const cases = all.filter((c) => (!only || only.includes(c.id)) && !(flag('no-holdout') && c.holdout));

  for (const model of models) {
    let falseAlarms = 0, cleanTotal = 0, hit = 0, flawTotal = 0, dropped = 0, invalid = 0, errors = 0, total = 0, cost = 0, ms = 0, findingsTotal = 0, nCalls = 0;
    const lines: string[] = [];
    for (const c of cases) {
      for (let r = 0; r < runs; r++) {
        const dossier = buildDossier(c.input);
        const { system, user } = buildReviewPrompt(dossier, GAME_YEAR);
        try {
          const out = await call(model, key, system, user);
          nCalls++; cost += out.cost; ms += out.ms; total += out.tokens;
          const parsed = parseReview(out.json, dossier);
          if (!parsed) { invalid++; lines.push(`  ${c.id} JSON non valido`); continue; }
          dropped += parsed.dropped; findingsTotal += parsed.findings.length;
          const serious = parsed.findings.filter((f) => f.severity !== 'bassa');
          if (c.kind === 'clean') {
            cleanTotal++;
            if (serious.length > 0) { falseAlarms++; lines.push(`  ${c.id} FALSO ALLARME: ${serious.map((f) => `${f.category}/${f.field} «${f.quote.slice(0, 50)}»`).join(' | ')}`); }
          } else {
            const expect = c.expect ?? [];
            flawTotal++;
            const ok = expect.some((e) => parsed.findings.some((f) => hits(f, e)));
            if (ok) hit++; else lines.push(`  ${c.id} MANCATO (${c.flaw}); trovati: ${parsed.findings.map((f) => `${f.category}/${f.field}`).join(', ') || 'nessuno'}`);
          }
        } catch (error: unknown) {
          errors++; lines.push(`  ${c.id} ERRORE ${(error as Error).message}`);
        }
      }
    }
    console.log(`\n== ${model}`);
    console.log(`  difetti trovati ${hit}/${flawTotal} · falsi allarmi ${falseAlarms}/${cleanTotal} su schede sane · citazioni scartate ${dropped} su ${findingsTotal + dropped} · JSON non validi ${invalid} · errori ${errors}`);
    console.log(`  ${nCalls ? Math.round(ms / nCalls / 100) / 10 : 0}s a scheda · ${nCalls ? (cost / nCalls).toFixed(5) : 0} $ a scheda · ${nCalls ? Math.round(total / nCalls) : 0} token`);
    lines.forEach((l) => console.log(l));
  }
}

main().catch((error: unknown) => { console.error(error); process.exit(1); });
