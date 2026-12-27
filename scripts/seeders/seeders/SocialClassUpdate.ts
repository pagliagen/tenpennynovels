/**
 * Passaggio da 8 a 10 fasce di Finanza (come sul regolamento).
 *
 * Esiste perché `seed:*:social-classes --force` cancella e ricrea le fasce
 * (e SystemConfigSeeder --force sovrascrive tutta la configurazione).
 * Qui si tocca solo il necessario e non si perde nulla di modificato dal gestionale:
 *   - socialclassconfigs: le fasce già presenti cambiano etichetta, soglie e ordine
 *     (i soldi restano quelli attuali); le due nuove si creano coi valori del CSV;
 *   - system_configurations `character_creation_social_classes`: riscritta dal CSV;
 *   - characterfinances: `socialClass` ricalcolata dal valore di Finanza.
 *     La rendita (`creditLine.maxWeekly`) cambia solo con --credit.
 *
 *   (senza opzioni)  mostra cosa cambierebbe
 *   --apply          scrive
 *   --credit         (con --apply) allinea anche la rendita dei personaggi spostati di fascia
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { getConnection } from '../utils/connection.js';
import { redisSeeder } from '../utils/redis-connection.js';

const CSV_PATH = join(dirname(fileURLToPath(import.meta.url)), '../data/social-class-configs.csv');
const CONFIG_KEY = 'character_creation_social_classes';

interface Row {
  name: string; label: string; minFinanceSkill: string; maxFinanceSkill: string;
  weeklyCredit: string; minCash: string; maxCash: string; hasPrivateApartment: string;
  apartmentType: string; bonusItems: string; displayOrder: string; description: string;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const credit = process.argv.includes('--credit');
  console.log(`🏛️  Fasce di Finanza ${apply ? '' : '[dry-run: usa --apply per scrivere]'}\n`);

  const rows = parse(readFileSync(CSV_PATH, 'utf-8'), {
    columns: true, skip_empty_lines: true, delimiter: ';', trim: true, relax_quotes: true,
  }) as Row[];
  const classes = rows.map(r => ({
    name: r.name, label: r.label,
    min: Number.parseInt(r.minFinanceSkill, 10), max: Number.parseInt(r.maxFinanceSkill, 10),
    weeklyCredit: Number.parseFloat(r.weeklyCredit),
    minCash: Number.parseFloat(r.minCash), maxCash: Number.parseFloat(r.maxCash),
    hasPrivateApartment: r.hasPrivateApartment === 'true',
    apartmentType: r.apartmentType || undefined,
    displayOrder: Number.parseInt(r.displayOrder, 10), description: r.description,
  }));
  const classOf = (finanza: number) => classes.find(c => finanza >= c.min && finanza <= c.max) ?? (finanza < 1 ? classes[0] : classes[classes.length - 1]);

  const { client, db } = await getConnection();
  try {
    const col = db.collection('social_class_configs');
    for (const c of classes) {
      const existing = await col.findOne({ name: c.name });
      if (!existing) {
        console.log(`   ➕ ${c.name} (${c.label}) ${c.min}-${c.max}: rendita ${c.weeklyCredit}, patrimonio ${c.minCash}-${c.maxCash}`);
        if (apply) {
          await col.insertOne({
            name: c.name, label: c.label, minFinanceSkill: c.min, maxFinanceSkill: c.max,
            weeklyCredit: c.weeklyCredit,
            initialWealth: { minCash: c.minCash, maxCash: c.maxCash, hasPrivateApartment: c.hasPrivateApartment, apartmentType: c.apartmentType, bonusItems: [] },
            displayOrder: c.displayOrder, description: c.description, createdAt: new Date(), updatedAt: new Date(),
          });
        }
      } else if (existing.label !== c.label || existing.minFinanceSkill !== c.min || existing.maxFinanceSkill !== c.max || existing.displayOrder !== c.displayOrder) {
        console.log(`   ✏️  ${c.name}: "${existing.label}" ${existing.minFinanceSkill}-${existing.maxFinanceSkill} → "${c.label}" ${c.min}-${c.max}`);
        if (apply) {
          await col.updateOne({ _id: existing._id }, { $set: { label: c.label, minFinanceSkill: c.min, maxFinanceSkill: c.max, displayOrder: c.displayOrder, updatedAt: new Date() } });
        }
      }
    }
    const known = new Set(classes.map(c => c.name));
    for (const extra of await col.find({ name: { $nin: [...known] } }).toArray()) {
      console.log(`   ⚠️  fascia fuori elenco, non toccata: ${extra.name}`);
    }

    const sys = db.collection('system_configurations');
    const value = classes.map(c => ({
      id: c.name, name: c.label, financeSkillRange: { min: c.min, max: c.max },
      weeklyCredit: c.weeklyCredit, initialWealth: { minCash: c.minCash, maxCash: c.maxCash },
    }));
    const cfg = await sys.findOne({ configKey: CONFIG_KEY });
    if (!cfg) console.log(`   ℹ️  ${CONFIG_KEY} assente: il backend usa i valori di default (già aggiornati)`);
    else {
      console.log(`   ✏️  ${CONFIG_KEY}: ${Array.isArray(cfg.value) ? cfg.value.length : '?'} → ${value.length} fasce`);
      if (apply) await sys.updateOne({ _id: cfg._id }, { $set: { value, updatedAt: new Date() } });
    }

    const fin = db.collection('character_finances');
    let moved = 0;
    const byTransition: Record<string, number> = {};
    for (const f of await fin.find({}, { projection: { socialClass: 1, financeSkillValue: 1, 'creditLine.maxWeekly': 1 } }).toArray()) {
      const target = classOf(f.financeSkillValue ?? 1);
      if (target.name === f.socialClass) continue;
      moved++;
      const key = `${f.socialClass} → ${target.name}`;
      byTransition[key] = (byTransition[key] ?? 0) + 1;
      if (apply) {
        const set: Record<string, unknown> = { socialClass: target.name };
        if (credit) set['creditLine.maxWeekly'] = target.weeklyCredit;
        await fin.updateOne({ _id: f._id }, { $set: set });
      }
    }
    console.log(`\n   👥 Personaggi che cambiano fascia: ${moved}`);
    Object.entries(byTransition).forEach(([k, n]) => console.log(`      ${k}: ${n}`));
    if (moved && !credit) console.log('      (rendita invariata; --credit per allinearla alla nuova fascia)');
  } finally {
    await client.close();
  }

  if (apply) {
    // Il backend tiene configurazione e fasce in memoria/Redis
    try {
      await redisSeeder.connect();
      await redisSeeder.getPublisher().del([`system_config:${CONFIG_KEY}`]);
      await redisSeeder.disconnect();
    } catch {
      console.log('   ⚠️  Cache Redis non svuotata: la configurazione si aggiorna entro un\'ora');
    }
    console.log('\n⚠️  Riavvia unified-backend: le fasce di Finanza sono in cache in memoria.');
  }
  console.log('\n👋 Done');
  process.exit(0);
}

main().catch(e => { console.error('❌ Failed:', e); process.exit(1); });
