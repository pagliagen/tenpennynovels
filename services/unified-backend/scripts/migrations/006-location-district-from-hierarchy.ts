/**
 * Migration: `Location.district` derivato dalla gerarchia
 *
 * WHY: il seeder copiava `parent.district || parent.name`: i sei distretti stanno sotto la root «London», quindi
 * tutte le location avevano `district: "London"`. Regola giusta (`computeDistrictNames`): root e distretti non hanno
 * un distretto (vuoto); quartieri e location portano il nome del loro antenato `district`. Il campo non è più
 * obbligatorio nel modello e non si sceglie più a mano: lo ricava il backend dal padre.
 *
 * SAFETY: idempotente (riscrive solo i valori diversi), tocca solo `district`. `--dry-run` conta soltanto.
 * Nessuna altra collection legge il valore «London» (`locationproperties` vuota, nessun filtro fisso nel codice).
 * In produzione: backup prima (vedi README), poi dry-run, poi esecuzione.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx -r dotenv/config scripts/migrations/006-location-district-from-hierarchy.ts --dry-run
 * npx tsx -r dotenv/config scripts/migrations/006-location-district-from-hierarchy.ts
 * ```
 *
 * @since 2026-12-19
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';
import { computeDistrictNames, type DistrictNode } from '../../src/core/location/utils/hierarchyRules';

type Row = DistrictNode & { _id: mongoose.Types.ObjectId; district?: string };

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const locations = mongoose.connection.collection('locations');
    const rows = (await locations.find({}, { projection: { name: 1, locationLevel: 1, parentLocation: 1, district: 1 } }).toArray()) as unknown as Row[];
    const target = computeDistrictNames(rows);

    const ops = rows
      .filter((r) => (r.district ?? '') !== target.get(String(r._id)))
      .map((r) => ({ updateOne: { filter: { _id: r._id }, update: { $set: { district: target.get(String(r._id)) ?? '' } } } }));
    const summary = new Map<string, number>();
    for (const value of target.values()) summary.set(value || '(vuoto: root e distretti)', (summary.get(value || '(vuoto: root e distretti)') ?? 0) + 1);

    process.stdout.write(`Location: ${rows.length}, da aggiornare: ${ops.length}\n`);
    for (const [district, n] of summary) process.stdout.write(`  ${district}: ${n}\n`);
    if (dryRun || ops.length === 0) return;
    const result = await locations.bulkWrite(ops as never);
    process.stdout.write(`Aggiornate: ${result.modifiedCount}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
