/**
 * Migration: le curiosità passano dalle location al loro `district`
 *
 * WHY: dal 2026-12-17 la «Cabinet of Curiosities» appartiene alla zona (`district`): la mappa
 * rapida mostra solo le curiosità della zona e il gestionale le modifica solo lì. Quelle già
 * salvate su quartieri e location diventerebbero invisibili. Si spostano sull'antenato `district`.
 *
 * SAFETY:
 * - idempotente: dopo l'esecuzione nessuna location non-district ha curiosità, quindi un secondo
 *   giro non trova nulla;
 * - **tutto o niente per zona**: se le curiosità della zona + quelle da spostare superano
 *   `MAX_CURIOSITIES` (10) la zona viene saltata e segnalata, nulla si perde;
 * - doppioni (stessa citazione e riferimento) scartati;
 * - location senza un `district` fra gli antenati: non toccate, segnalate;
 * - prima di scrivere salva in un file JSON i valori originali delle location svuotate
 *   (`--backup-file=<percorso>`, default nella cartella temporanea): serve per tornare indietro;
 * - `--dry-run` non scrive né il DB né il file.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx scripts/migrations/005-curiosities-to-district.ts --dry-run
 * npx tsx scripts/migrations/005-curiosities-to-district.ts
 * ```
 * In produzione: backup del DB prima (vedi README), poi dry-run, poi esecuzione.
 *
 * @since 2026-12-17
 */

import os from 'node:os';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';
import { MAX_CURIOSITIES } from '../../src/core/location/constants/locationCuriosities';

interface Curiosity {
  quote: string;
  reference: string;
  source?: string;
}

interface LocationDoc {
  _id: mongoose.Types.ObjectId;
  name: string;
  locationLevel: string;
  parentLocation?: mongoose.Types.ObjectId | null;
  sortOrder?: number;
  curiosities?: Curiosity[];
}

const keyOf = (c: Curiosity): string => `${c.quote.trim()}\u0000${c.reference.trim()}`;

/** Primo antenato di livello `district` (la location stessa se lo è); `null` se non c'è. Protetto dai cicli. */
function findDistrict(start: LocationDoc, byId: Map<string, LocationDoc>): LocationDoc | null {
  const seen = new Set<string>();
  let current: LocationDoc | undefined = start;
  while (current && !seen.has(String(current._id))) {
    if (current.locationLevel === 'district') return current;
    seen.add(String(current._id));
    current = current.parentLocation ? byId.get(String(current.parentLocation)) : undefined;
  }
  return null;
}

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const backupArg = process.argv.find((a) => a.startsWith('--backup-file='))?.slice('--backup-file='.length);
  const backupFile = backupArg || path.join(os.tmpdir(), `curiosities-backup-${Date.now()}.json`);
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const collection = mongoose.connection.collection<LocationDoc>('locations');
    const all = await collection
      .find({}, { projection: { name: 1, locationLevel: 1, parentLocation: 1, sortOrder: 1, curiosities: 1 } })
      .toArray();
    const byId = new Map(all.map((l) => [String(l._id), l]));
    const toMove = all.filter((l) => l.locationLevel !== 'district' && (l.curiosities?.length ?? 0) > 0);
    process.stdout.write(`Location totali: ${all.length}, non-district con curiosità: ${toMove.length}\n`);

    const groups = new Map<string, { district: LocationDoc; sources: LocationDoc[] }>();
    const orphans: LocationDoc[] = [];
    for (const loc of toMove) {
      const district = findDistrict(loc, byId);
      if (!district) {
        orphans.push(loc);
        continue;
      }
      const group = groups.get(String(district._id)) ?? { district, sources: [] };
      group.sources.push(loc);
      groups.set(String(district._id), group);
    }
    for (const o of orphans) process.stdout.write(`SALTATA (nessun district fra gli antenati): ${o.name}\n`);

    const writes: { districtId: mongoose.Types.ObjectId; merged: Curiosity[]; sources: LocationDoc[] }[] = [];
    for (const { district, sources } of groups.values()) {
      const merged = [...(district.curiosities ?? [])];
      const seen = new Set(merged.map(keyOf));
      for (const src of [...sources].sort((a, b) => a.name.localeCompare(b.name))) {
        for (const c of src.curiosities ?? []) {
          if (seen.has(keyOf(c))) continue;
          seen.add(keyOf(c));
          merged.push(c);
        }
      }
      if (merged.length > MAX_CURIOSITIES) {
        process.stdout.write(
          `SALTATA (${merged.length} curiosità > ${MAX_CURIOSITIES}): ${district.name} ← ${sources.map((s) => s.name).join(', ')}\n`
        );
        continue;
      }
      process.stdout.write(`${district.name}: ${district.curiosities?.length ?? 0} proprie + ${merged.length - (district.curiosities?.length ?? 0)} spostate da ${sources.map((s) => s.name).join(', ')}\n`);
      writes.push({ districtId: district._id, merged, sources });
    }

    if (dryRun || writes.length === 0) {
      process.stdout.write(dryRun ? '--dry-run: nessuna scrittura.\n' : 'Niente da spostare.\n');
      return;
    }

    writeFileSync(
      backupFile,
      JSON.stringify(
        writes.flatMap((w) => w.sources.map((s) => ({ _id: String(s._id), name: s.name, curiosities: s.curiosities }))),
        null,
        2
      )
    );
    process.stdout.write(`Backup dei valori originali: ${backupFile}\n`);

    let moved = 0;
    for (const w of writes) {
      // Prima la zona, poi si svuotano le sorgenti: un'interruzione nel mezzo lascia doppioni, mai perdite
      // (il secondo giro li scarta, uguali per citazione e riferimento).
      await collection.updateOne({ _id: w.districtId }, { $set: { curiosities: w.merged } });
      await collection.updateMany({ _id: { $in: w.sources.map((s) => s._id) } }, { $set: { curiosities: [] } });
      moved += w.sources.length;
    }
    process.stdout.write(`Zone aggiornate: ${writes.length}, location svuotate: ${moved}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
