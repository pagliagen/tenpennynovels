/**
 * Migration: livello di pericolosità delle location
 *
 * WHY: `Location.dangerLevel` (registro chiuso, `core/location/constants/locationDanger.ts`)
 * è un campo nuovo. Le location esistenti partono tutte da «Zona sicura» (`sicura`);
 * `curiosities` e `notice` restano vuote.
 *
 * SAFETY: idempotente e non sovrascrive. Tocca solo le location SENZA `dangerLevel`, quindi
 * rieseguirla dopo che il gestionale ha cambiato un livello non lo riporta a `sicura`.
 * `--dry-run` conta soltanto.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx scripts/migrations/003-location-danger-level.ts --dry-run
 * npx tsx scripts/migrations/003-location-danger-level.ts
 * ```
 * In produzione: backup prima (vedi README), poi dry-run, poi esecuzione.
 *
 * @since 2026-12-16
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';
import { DEFAULT_LOCATION_DANGER } from '../../src/core/location/constants/locationDanger';

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const locations = mongoose.connection.collection('locations');
    const total = await locations.countDocuments({});
    const filter = { dangerLevel: { $exists: false } };
    const count = await locations.countDocuments(filter);
    process.stdout.write(`Location totali: ${total}, senza dangerLevel: ${count}\n`);
    if (dryRun || count === 0) return;
    const result = await locations.updateMany(filter, { $set: { dangerLevel: DEFAULT_LOCATION_DANGER } });
    process.stdout.write(`Aggiornate a «${DEFAULT_LOCATION_DANGER}»: ${result.modifiedCount}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
