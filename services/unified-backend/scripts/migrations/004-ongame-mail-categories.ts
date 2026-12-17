/**
 * Migration: Posta ON con tipologie (posta, telefonata, evento, oggetto)
 *
 * WHY: il modello è cambiato (`core/chat/models/OnGameThread.ts`, `OnGameMessage.ts`): niente costi, ritardi
 * né `recipientId`. Nessuno aveva mai usato la Posta ON, quindi invece di trasformare i dati si svuota tutto:
 * - DROP delle collection `ongame_threads` e `ongame_messages` (gli indici nuovi li crea Mongoose all'avvio)
 * - cancella le configurazioni `postal_message_type_*` (costi e ritardi non esistono più)
 *
 * SAFETY: DISTRUTTIVA. Se in quelle collection ci fossero messaggi veri, fare prima un backup (README).
 * `--dry-run` conta soltanto.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx scripts/migrations/004-ongame-mail-categories.ts --dry-run
 * npx tsx scripts/migrations/004-ongame-mail-categories.ts
 * ```
 *
 * @since 2026-12-17
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongodbUri || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const db = mongoose.connection;
    const configFilter = { configKey: /^postal_message_type_/ };
    const configs = db.collection('system_configurations');

    for (const name of ['ongame_threads', 'ongame_messages']) {
      process.stdout.write(`${name}: ${await db.collection(name).countDocuments({})} documenti\n`);
      if (dryRun) continue;
      try {
        await db.dropCollection(name);
      } catch (error) {
        if ((error as { code?: number }).code !== 26) throw error; // 26 = la collection non esiste
      }
    }
    const cfgCount = await configs.countDocuments(configFilter);
    process.stdout.write(`Config postali: ${cfgCount}\n`);
    if (!dryRun) await configs.deleteMany(configFilter);
    process.stdout.write(dryRun ? 'Dry-run: nulla modificato\n' : 'Fatto\n');
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
