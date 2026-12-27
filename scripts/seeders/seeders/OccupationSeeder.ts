/**
 * Occupation Seeder - Standalone Script
 *
 * Allinea la collection `occupations` a data/occupations.csv, per nome.
 *
 * Non cancella e non reinserisce: Character.occupation e
 * Item.requirements.occupations puntano agli `_id`, che devono restare quelli.
 *
 *   (senza opzioni)  crea solo se la collection è vuota
 *   --dry-run        stampa le differenze senza scrivere
 *   --force          applica le differenze (sovrascrive anche le modifiche fatte
 *                    dal gestionale ai campi del CSV; isActive e immagine restano)
 */

import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { ObjectId } from 'mongodb';
import { getConnection } from '../utils/connection.js';
import { ParsedOccupation, readOccupationCsv, validateOccupations } from '../utils/occupationCsv.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CSV_PATH = join(__dirname, '../data/occupations.csv');
const SYSTEM_USER_ID = '000000000000000000000000';

interface StoredSlot {
  options?: ObjectId[];
  group?: string;
}

function toDocument(occ: ParsedOccupation, skillIds: Map<string, ObjectId>) {
  const id = (name: string) => skillIds.get(name.toLowerCase())!;
  return {
    name: occ.name,
    description: occ.description,
    category: occ.category,
    contacts: occ.contacts,
    earnings: occ.earnings,
    requiredSkillSlots: occ.slots.map((slot) => ({
      _id: new ObjectId(),
      options: slot.skillNames.map(id),
      ...(slot.group ? { group: slot.group } : {}),
    })),
    bonusSkills: occ.bonuses.map((b) => ({ _id: new ObjectId(), skillId: id(b.skillName), bonusValue: b.value })),
    image: occ.image,
  };
}

/** Rappresentazione leggibile di un campo, per confronto e stampa */
function describe(field: string, value: any, skillNames: Map<string, string>): string {
  const name = (id: unknown) => skillNames.get(String(id)) ?? `?${String(id)}`;
  if (field === 'requiredSkillSlots') {
    return ((value ?? []) as StoredSlot[])
      .map((s) => (s.group ? `@${s.group}` : (s.options ?? []).map(name).join('/')))
      .join(' | ');
  }
  if (field === 'bonusSkills') {
    return (value ?? []).map((b: any) => `${name(b.skillId)}:${b.bonusValue}`).join(' | ');
  }
  return String(value ?? '');
}

async function seedOccupations() {
  console.log('💼 Occupation Seeder\n');
  const dryRun = process.argv.includes('--dry-run');
  const force = process.argv.includes('--force');
  const { client, db } = await getConnection();

  try {
    const occupationsCol = db.collection('occupations');
    const existing = await occupationsCol.find({}).toArray();

    if (existing.length > 0 && !force && !dryRun) {
      console.log(`   ℹ️  ${existing.length} occupations already exist, skipping`);
      console.log('   💡 Use --dry-run to see the differences, --force to apply them\n');
      return;
    }

    const allSkills = await db.collection('skills').find({}, { projection: { name: 1 } }).toArray();
    const skillIds = new Map<string, ObjectId>(allSkills.map((s: any) => [s.name.toLowerCase(), s._id]));
    const skillNames = new Map<string, string>(allSkills.map((s: any) => [String(s._id), s.name]));

    const occupations = readOccupationCsv(CSV_PATH);
    console.log(`   📊 ${occupations.length} occupations in CSV, ${existing.length} in DB, ${skillIds.size} skills\n`);

    const errors = validateOccupations(occupations, allSkills.map((s: any) => s.name));
    if (errors.length > 0) {
      console.error(`❌ CSV non valido, nessuna scrittura:\n${errors.map((e) => `   - ${e}`).join('\n')}`);
      process.exitCode = 1;
      return;
    }

    const byName = new Map<string, any>(existing.map((o: any) => [o.name, o]));
    let created = 0;
    let updated = 0;
    let unchanged = 0;

    for (const occupation of occupations) {
      const next = toDocument(occupation, skillIds);
      const current = byName.get(occupation.name);

      if (!current) {
        created++;
        console.log(`   ➕ ${occupation.name}`);
        if (!dryRun) {
          await occupationsCol.insertOne({
            ...next,
            isActive: true,
            createdBy: new ObjectId(SYSTEM_USER_ID),
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
        continue;
      }

      if (current.image) next.image = current.image;
      const changes = (Object.keys(next) as Array<keyof typeof next>).filter(
        (field) => describe(field, current[field], skillNames) !== describe(field, next[field], skillNames)
      );
      if (changes.length === 0) {
        unchanged++;
        continue;
      }

      updated++;
      console.log(`   ✏️  ${occupation.name}`);
      for (const field of changes) {
        console.log(`      ${field}\n        - ${describe(field, current[field], skillNames)}\n        + ${describe(field, next[field], skillNames)}`);
      }
      if (!dryRun) {
        const set = Object.fromEntries(changes.map((field) => [field, next[field]]));
        await occupationsCol.updateOne({ _id: current._id }, { $set: { ...set, updatedAt: new Date() } });
      }
    }

    const inCsv = new Set(occupations.map((o) => o.name));
    const extra = existing.filter((o: any) => !inCsv.has(o.name));
    if (extra.length > 0) {
      console.log(`\n   ⚠️  Nel DB ma non nel CSV (non toccate): ${extra.map((o: any) => o.name).join(', ')}`);
    }

    console.log(`\n   ✅ ${dryRun ? '[dry-run] ' : ''}create ${created}, aggiornate ${updated}, invariate ${unchanged}\n`);
  } catch (error) {
    console.error('❌ Failed:', error);
    process.exitCode = 1;
  } finally {
    await client.close();
    console.log('👋 Done');
  }
}

void seedOccupations();
