/**
 * Migration: toglie la configurazione `bot_management_enabled`
 *
 * WHY: il bot non è nel pacchetto di rilascio e il codice del gioco che la leggeva (feature `botAdmin`, tab «Bot» del
 * gestionale) è stato rimosso il 2026-12-20. La voce restava nell'editor delle configurazioni (sezione `ai_features`)
 * senza fare più nulla.
 *
 * SAFETY: tocca SOLO `system_configurations` con `configKey: 'bot_management_enabled'`, idempotente. NON elimina
 * l'utente `system-bot` né i suoi personaggi: li elenca soltanto, perché cancellare utenti e personaggi è una decisione
 * a parte. La cache Redis (`system_config:bot_management_enabled`, TTL 1h) va svuotata a parte, se serve.
 * `--dry-run` conta soltanto. In produzione: backup prima (vedi README), poi dry-run, poi esecuzione.
 *
 * HOW TO RUN:
 * ```bash
 * cd services/unified-backend
 * npx tsx -r dotenv/config scripts/migrations/007-remove-bot-management-flag.ts --dry-run
 * npx tsx -r dotenv/config scripts/migrations/007-remove-bot-management-flag.ts
 * ```
 *
 * @since 2026-12-20
 */

import mongoose from 'mongoose';
import { appConfig } from '../../src/config/runtime';

const KEY = 'bot_management_enabled';

async function migrate(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const uri = appConfig.db.mongoUrl || process.env.MONGODB_URI;
  if (!uri) throw new Error('MongoDB URI mancante');
  await mongoose.connect(uri);
  try {
    const db = mongoose.connection;
    const configs = db.collection('system_configurations');
    const found = await configs.countDocuments({ configKey: KEY });
    process.stdout.write(`Configurazione ${KEY}: ${found === 0 ? 'già assente' : 'presente'}\n`);

    const botUser = await db.collection('users').findOne({ username: 'system-bot' }, { projection: { _id: 1 } });
    if (botUser) {
      const owned = await db.collection('characters').countDocuments({ userId: botUser._id });
      process.stdout.write(`Utente system-bot presente, personaggi che possiede: ${owned} (non toccati)\n`);
    } else {
      process.stdout.write('Utente system-bot: assente\n');
    }

    if (dryRun || found === 0) return;
    const result = await configs.deleteOne({ configKey: KEY });
    process.stdout.write(`Eliminate: ${result.deletedCount}\n`);
    process.stdout.write(`Se il backend è in esecuzione, svuota la cache: DEL system_config:${KEY} (TTL 1h)\n`);
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error: unknown) => {
  process.stderr.write(`Migrazione fallita: ${String(error)}\n`);
  process.exit(1);
});
