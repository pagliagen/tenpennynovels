/**
 * Migration: `Location.district` = il distretto vero, non sempre la root
 *
 * WHY: il seeder copiava `parent.district || parent.name`: i sei distretti avevano come padre la root
 * «London», quindi tutte le 78 location avevano `district: "London"`. Regola corretta: root e distretti
 * = il proprio nome; quartieri e location = nome dell'antenato di livello `district`.
 *
 * SAFETY: idempotente (riscrive solo i valori diversi). Location senza un antenato `district` e non
 * root/district: non toccate, segnalate. `--dry-run` elenca soltanto. Nessuna altra collection legge
 * il valore «London» (verificato: `locationproperties` vuota, nessun filtro fisso nel codice).
 * In produzione: backup prima (vedi README), poi dry-run, poi esecuzione.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx scripts/migrations/006-location-district-from-hierarchy.ts --dry-run
 * npx tsx scripts/migrations/006-location-district-from-hierarchy.ts
 * ```
 *
 * @since 2026-12-19
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';

interface Row { _id: mongoose.Types.ObjectId; name: string; locationLevel: string; parentLocation?: mongoose.Types.ObjectId; district?: string }

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const locations = mongoose.connection.collection('locations');
    const rows = (await locations.find({}, { projection: { name: 1, locationLevel: 1, parentLocation: 1, district: 1 } }).toArray()) as unknown as Row[];
    const byId = new Map(rows.map((r) => [String(r._id), r]));

    const targetOf = (row: Row): string | null => {
      if (row.locationLevel === 'root' || row.locationLevel === 'district') return row.name;
      let cursor: Row | undefined = row.parentLocation ? byId.get(String(row.parentLocation)) : undefined;
      for (let guard = 0; cursor && guard < 10; guard += 1) {
        if (cursor.locationLevel === 'district') return cursor.name;
        cursor = cursor.parentLocation ? byId.get(String(cursor.parentLocation)) : undefined;
      }
      return null;
    };

    const ops: Array<{ updateOne: { filter: { _id: Row['_id'] }; update: { $set: { district: string } } } }> = [];
    const unresolved: string[] = [];
    const summary = new Map<string, number>();
    for (const row of rows) {
      const target = targetOf(row);
      if (target === null) { unresolved.push(row.name); continue; }
      summary.set(target, (summary.get(target) ?? 0) + 1);
      if (row.district !== target) ops.push({ updateOne: { filter: { _id: row._id }, update: { $set: { district: target } } } });
    }

    process.stdout.write(`Location: ${rows.length}, da aggiornare: ${ops.length}, non risolvibili: ${unresolved.length}\n`);
    for (const [district, n] of summary) process.stdout.write(`  ${district}: ${n}\n`);
    if (unresolved.length) process.stdout.write(`Non toccate (nessun antenato district): ${unresolved.join(', ')}\n`);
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
