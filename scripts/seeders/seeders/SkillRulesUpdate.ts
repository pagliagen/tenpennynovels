/**
 * Aggiornamento mirato delle regole sulle abilità (basi e tetto di creazione).
 *
 * Esiste perché SkillSeeder --force rigenera gli `_id` delle abilità e
 * SystemConfigSeeder --force sovrascrive tutta la configurazione.
 *
 *   (senza opzioni)  mostra le differenze senza scrivere
 *   --apply          scrive
 */

import { getConnection } from '../utils/connection.js';
import { redisSeeder } from '../utils/redis-connection.js';

const SKILL_BASES: Record<string, string | number> = {
  Matematica: 5,
  Occultismo: 1,
  Psichiatria: 1,
  Schivare: 'FORMULA:DEX/2',
};

const CONFIGS: Record<string, string | number> = {
  character_creation_skills_creation_cap: 85,
  character_creation_skills_creation_cap_with_occupation: 85,
  character_creation_skills_description:
    'Abilità: 200 base + professione (EDUx4) + hobby (INTx2). Tetto di creazione 85, bonus professione incluso; gameplay 99.',
};

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(`🎯 Regole abilità ${apply ? '' : '[dry-run: usa --apply per scrivere]'}\n`);
  const { client, db } = await getConnection();
  const changedKeys: string[] = [];

  try {
    for (const [name, baseValue] of Object.entries(SKILL_BASES)) {
      const skill = await db.collection('skills').findOne({ name });
      if (!skill) throw new Error(`Abilità non trovata: ${name}`);
      if (skill.baseValue === baseValue) continue;
      console.log(`   ✏️  ${name}: ${skill.baseValue} → ${baseValue}`);
      if (apply) {
        await db.collection('skills').updateOne({ _id: skill._id }, { $set: { baseValue, updatedAt: new Date() } });
      }
    }

    const configs = db.collection('system_configurations');
    for (const [configKey, value] of Object.entries(CONFIGS)) {
      const current = await configs.findOne({ configKey });
      if (!current) throw new Error(`Configurazione non trovata: ${configKey}`);
      if (current.value === value) continue;
      console.log(`   ✏️  ${configKey}: ${current.value} → ${value}`);
      if (apply) {
        await configs.updateOne({ _id: current._id }, { $set: { value, updatedAt: new Date() } });
        changedKeys.push(configKey);
      }
    }
  } finally {
    await client.close();
  }

  if (changedKeys.length > 0) {
    // Il backend tiene i valori in Redis per un'ora
    try {
      await redisSeeder.connect();
      await redisSeeder.getPublisher().del(changedKeys.map((key) => `system_config:${key}`));
      await redisSeeder.disconnect();
    } catch {
      console.log('   ⚠️  Cache Redis non svuotata: i nuovi tetti valgono entro un\'ora');
    }
  }

  console.log('\n👋 Done');
  process.exit(0);
}

main().catch((error) => {
  console.error('❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
