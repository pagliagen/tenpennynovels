/**
 * Migration: le bozze possono leggere le schede altrui
 *
 * WHY: l'hook pre-save di Character.ts salvava `-game:character:read` in `characterPermissions`
 * di ogni bozza, quindi `GET /game/characters/:id?view=sheet` rispondeva 403 a chi era ancora
 * in creazione. Dal 2026-12-12 l'hook non lo aggiunge più; i documenti già salvati lo
 * conservano finché non cambiano stato, perché il permesso è denormalizzato.
 *
 * SAFETY: idempotente. `--dry-run` conta soltanto.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx scripts/migrations/002-draft-can-read-other-characters.ts --dry-run
 * npx tsx scripts/migrations/002-draft-can-read-other-characters.ts
 * ```
 *
 * @since 2026-12-12
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';

const DENY = '-game:character:read';

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const characters = mongoose.connection.collection('characters');
    const filter = { characterPermissions: DENY };
    const count = await characters.countDocuments(filter);
    process.stdout.write(`Personaggi con ${DENY}: ${count}\n`);
    if (dryRun || count === 0) return;
    const result = await characters.updateMany(filter, { $pull: { characterPermissions: DENY } } as never);
    process.stdout.write(`Aggiornati: ${result.modifiedCount}\n`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
