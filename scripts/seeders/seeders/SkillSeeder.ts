/**
 * Skill Seeder - Standalone Script
 *
 * Reads skills from CSV, seeds MongoDB.
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { getConnection } from '../utils/connection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CSV_PATH = join(__dirname, '../data/skills.csv');

// Skill governate solo dal master al seed iniziale (es. Mythos di CoC: non si compra con px,
// cresce solo in gioco). Modificabile in seguito dal pannello gestione skill (campo lockedForPlayer).
const LOCKED_FOR_PLAYER_SKILLS = ['Occultismo'];

// Sezioni della pagina «Skill» del regolamento (documenti): 1:1 con le categorie.
// Accademiche, Arti e mestieri, Fisiche, Mentali, Sociali, Finanza.
const VALID_CATEGORIES = ['knowledge', 'arts_crafts', 'physical', 'mental', 'social', 'financial'];

interface SkillRow {
  name: string;
  baseValue: string;
  category: string;
  description: string;
  isPlaceholder: string;
  placeholderType: string;
  canRollWithoutPoints: string;
}

function parseBaseValue(baseValueStr: string): string | number {
  if (!baseValueStr || baseValueStr.trim() === '') return 15;

  const val = baseValueStr.trim();

  if (val.startsWith('VALUE:')) {
    const num = Number.parseInt(val.replace('VALUE:', ''));
    if (Number.isNaN(num)) throw new Error(`Invalid VALUE format: "${val}"`);
    return num;
  }

  if (val.startsWith('FORMULA:')) {
    if (!/^FORMULA:(STR|DEX|INT|CON|APP|POW|SIZ|EDU)(\/[2-9])?$/.test(val)) {
      throw new Error(`Invalid FORMULA: "${val}"`);
    }
    return val;
  }

  const parsed = Number.parseInt(val);
  if (Number.isNaN(parsed)) throw new Error(`Invalid baseValue: "${val}"`);
  return parsed;
}

async function seedSkills() {
  console.log('🎯 Skill Seeder\n');
  const { client, db } = await getConnection();

  try {
    const skillsCol = db.collection('skills');
    const force = process.argv.includes('--force');

    const existingCount = await skillsCol.countDocuments();
    if (existingCount > 0 && !force) {
      console.log(`   ℹ️  ${existingCount} skills already exist, skipping`);
      console.log('   💡 Use --force to re-seed\n');
      return;
    }

    console.log('   📄 Reading skills from CSV...');
    const fileContent = readFileSync(CSV_PATH, 'utf-8');
    const records = parse(fileContent, {
      columns: true,
      skip_empty_lines: true,
      delimiter: ';',
      trim: true,
      relax_quotes: true,
    }) as SkillRow[];

    console.log(`   📊 Parsed ${records.length} skills from CSV\n`);

    const invalid = records.filter(r => !VALID_CATEGORIES.includes(r.category));
    if (invalid.length > 0) {
      throw new Error(
        `Categoria non valida (ammesse: ${VALID_CATEGORIES.join(', ')}): ` +
        invalid.map(r => `${r.name}=${r.category}`).join(', ')
      );
    }

    if (existingCount > 0) {
      console.log(`   🗑️  Clearing ${existingCount} existing skills...`);
      await skillsCol.deleteMany({});
    }

    const skills = records
      .filter(r => r.name && r.description)
      .map(r => ({
        name: r.name,
        baseValue: parseBaseValue(r.baseValue),
        category: r.category,
        description: r.description,
        visible: true,
        defaultSkill: true,
        isPlaceholder: r.isPlaceholder === 'true',
        placeholderType: r.placeholderType || undefined,
        predefinedValues: [],
        canRollWithoutPoints: r.canRollWithoutPoints === 'true',
        lockedForPlayer: LOCKED_FOR_PLAYER_SKILLS.includes(r.name),
        createdAt: new Date(),
        updatedAt: new Date()
      }));

    skills.sort((a, b) => a.name.localeCompare(b.name, 'it'));

    await skillsCol.insertMany(skills);
    console.log(`   ✅ Created ${skills.length} skills\n`);

    const categories: Record<string, number> = {};
    skills.forEach(s => { categories[s.category] = (categories[s.category] || 0) + 1; });
    console.log('📊 Stats by category:');
    Object.entries(categories).forEach(([cat, count]) => console.log(`   ${cat}: ${count}`));
    console.log('');

  } catch (error) {
    console.error('❌ Failed:', error);
    process.exit(1);
  } finally {
    await client.close();
    console.log('👋 Done');
  }
}

void seedSkills();
