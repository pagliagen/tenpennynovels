/**
 * Allinea le categorie delle abilità alle sezioni della pagina «Skill» del regolamento.
 *
 * Esiste perché SkillSeeder --force rigenera gli `_id` delle abilità.
 * Aggiorna `skills.category` e la copia denormalizzata in `characters.skills[].category`.
 * Idempotente: un secondo lancio non modifica nulla.
 *
 *   (senza opzioni)  mostra le differenze senza scrivere
 *   --apply          scrive
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { getConnection } from '../utils/connection.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CSV_PATH = join(__dirname, '../data/skills.csv');

const VALID = ['knowledge', 'arts_crafts', 'physical', 'mental', 'social', 'financial'];

// vecchia → nuova
const MAP: Record<string, string> = {
  artistic: 'arts_crafts',
  technical: 'arts_crafts',
  combat: 'physical',
  general: 'mental',
};

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(`🎯 Categorie abilità ${apply ? '' : '[dry-run: usa --apply per scrivere]'}\n`);

  const rows = parse(readFileSync(CSV_PATH, 'utf-8'), {
    columns: true,
    skip_empty_lines: true,
    delimiter: ';',
    trim: true,
    relax_quotes: true,
  }) as { name: string; category: string }[];
  const expected = new Map(rows.map((r) => [r.name, r.category]));
  const wrong = rows.filter((r) => !VALID.includes(r.category));
  if (wrong.length) throw new Error(`CSV con categorie non valide: ${wrong.map((r) => r.name).join(', ')}`);

  const { client, db } = await getConnection();
  try {
    const skills = db.collection('skills');
    const dbSkills = await skills.find({}, { projection: { name: 1, category: 1 } }).toArray();
    const dbNames = new Set(dbSkills.map((s) => s.name as string));

    const missing = [...expected.keys()].filter((n) => !dbNames.has(n));
    if (missing.length) throw new Error(`Abilità del CSV non trovate nel DB: ${missing.join(', ')}`);

    let changed = 0;
    for (const s of dbSkills) {
      const target = expected.get(s.name as string);
      if (!target) {
        console.log(`   ⚠️  ${s.name}: non è nel CSV, lasciata com'è (${s.category})`);
        continue;
      }
      if (s.category === target) continue;
      console.log(`   ✏️  ${s.name}: ${s.category} → ${target}`);
      changed++;
      if (apply) await skills.updateOne({ _id: s._id }, { $set: { category: target, updatedAt: new Date() } });
    }
    console.log(`\n   Abilità da aggiornare: ${changed}`);

    // Copia denormalizzata nelle schede: si può correggere solo con la mappa
    // (non si sa a quale abilità appartiene una categoria sconosciuta oltre al nome)
    const characters = db.collection('characters');
    let sheets = 0;
    for (const [from, to] of Object.entries(MAP)) {
      const filter = { 'skills.category': from };
      const n = await characters.countDocuments(filter);
      if (n === 0) continue;
      console.log(`   ✏️  personaggi con skills.category "${from}": ${n} → ${to}`);
      sheets += n;
      if (apply) {
        await characters.updateMany(filter, { $set: { 'skills.$[s].category': to } }, { arrayFilters: [{ 's.category': from }] });
      }
    }
    console.log(`   Personaggi da aggiornare: ${sheets}`);

    // Controllo finale: niente categorie fuori dalle sei
    if (apply) {
      const left = await skills.countDocuments({ category: { $nin: VALID } });
      if (left > 0) throw new Error(`Restano ${left} abilità con categoria non valida`);
      console.log('\n   ✅ Tutte le abilità hanno una categoria valida');
    }
  } finally {
    await client.close();
  }

  console.log('\n👋 Done');
  process.exit(0);
}

main().catch((error) => {
  console.error('❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
