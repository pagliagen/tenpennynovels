/**
 * Misura la ricerca vettoriale sulle DOMANDE (Fase 0 del piano «ricerca per
 * paragrafi»): confronta sezioni intere e pezzi, senza toccare Qdrant.
 *
 *   npx tsx src/scripts/questionEval.ts [--out file.json] [--pieces 450,300] [--model nome]
 *
 * Legge le sezioni da Mongo (`documentchunks`, ricomposte per `splitIndex`),
 * le spezza con `splitIntoPieces` (lo stesso codice del worker) e passa tutto
 * a `python/question_eval.py`, che calcola i coseni con il modello di embedding.
 * Le domande etichettate sono in `questionEval.cases.json`.
 *
 * Il testo embeddato è `titolo\nintestazione\n\ntesto`, come nel worker.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { MongoClient } from 'mongodb';

import { splitIntoPieces } from '../utils/ChunkParser';

interface Case { id: string; q: string; expected: Array<[string, string]>; must?: string }
interface Cases { covered: Case[]; uncovered: Array<{ id: string; q: string }> }

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main(): Promise<void> {
  const cases = JSON.parse(readFileSync(path.join(__dirname, 'questionEval.cases.json'), 'utf8')) as Cases;
  const sizes = (arg('pieces') ?? '450').split(',').map(Number);
  const model = arg('model') ?? 'paraphrase-multilingual-MiniLM-L12-v2';

  const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://localhost:27017/tenpennynovels');
  await client.connect();
  const db = client.db();
  const docs = await db.collection('documents').find({}, { projection: { title: 1, type: 1 } }).toArray();
  const rows = await db.collection('documentchunks').find({}).sort({ documentId: 1, slug: 1, splitIndex: 1 }).toArray();
  await client.close();

  const titles = new Map(docs.map((d) => [d._id.toString(), String(d.title ?? '')]));
  const sections = new Map<string, { documentId: string; title: string; slug: string; heading: string; content: string }>();
  for (const row of rows) {
    const documentId = String(row.documentId);
    const title = titles.get(documentId);
    if (title === undefined) continue; // chunk orfano
    const key = `${documentId}:${row.slug}`;
    const section = sections.get(key);
    if (section) section.content += `\n\n${row.content ?? ''}`;
    else sections.set(key, { documentId, title, slug: String(row.slug), heading: String(row.heading ?? ''), content: String(row.content ?? '') });
  }

  const labelled = [...sections.values()];
  const missing: string[] = [];
  const questions = cases.covered.map((c) => {
    const expected = c.expected.map(([title, slug]) => `${title}#${slug}`);
    for (const e of expected) if (!labelled.some((s) => `${s.title}#${s.slug}` === e)) missing.push(`${c.id}: ${e}`);
    const re = c.must ? new RegExp(c.must, 'i') : null;
    const stale = re
      ? c.expected.filter(([title, slug]) => {
          const s = labelled.find((x) => x.title === title && x.slug === slug);
          return s && !re.test(s.content);
        })
      : [];
    if (stale.length) missing.push(`${c.id}: «${c.must}» non compare in ${stale.map((s) => s.join('#')).join(', ')}`);
    return { id: c.id, q: c.q, expected };
  });
  if (missing.length) {
    console.error(`Etichette non valide (documenti cambiati?):\n  ${missing.join('\n  ')}`);
    process.exitCode = 1;
  }

  const variants = [
    { name: 'sezione intera', sections: labelled.map((s) => ({ ...s, pieces: [s.content] })) },
    ...sizes.flatMap((size) => [
      { name: `pezzi ${size}`, sections: labelled.map((s) => ({ ...s, pieces: splitIntoPieces(s.content, { targetChars: size }).map((p) => p.text) })) },
    ]),
    ...(sizes.length === 1 ? [{
      name: `pezzi ${sizes[0]} +sovrapp.`,
      sections: labelled.map((s) => ({ ...s, pieces: splitIntoPieces(s.content, { targetChars: sizes[0] as number, overlapChars: 120 }).map((p) => p.text) })),
    }] : []),
  ];

  const input = { model, questions, uncovered: cases.uncovered, variants: variants.map((v) => ({
    name: v.name,
    sections: v.sections.map((s) => ({ id: `${s.title}#${s.slug}`, prefix: `${s.title}\n${s.heading}\n\n`, pieces: s.pieces })),
  })) };

  const inputPath = arg('out') ?? path.join(process.env.TMPDIR || '/tmp', 'question-eval-input.json');
  writeFileSync(inputPath, JSON.stringify(input));
  const python = process.env.PYTHON || path.join(__dirname, '../../python/venv/bin/python');
  const result = spawnSync(python, ['-I', path.join(__dirname, '../../python/question_eval.py'), inputPath], { stdio: 'inherit' });
  if (result.status) process.exitCode = result.status;
}

main().catch((error) => { console.error(error); process.exit(1); });
