/**
 * Location Seeder - Standalone Script
 *
 * Reads locations from CSV, builds hierarchy (root → district → location),
 * seeds MongoDB.
 */

import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { getConnection } from '../utils/connection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CSV_PATH = join(__dirname, '../data/locations.csv');
const IMAGES_DIR = join(__dirname, '../../../apps/game/public/artifacts/locations');

interface LocationRow {
  name: string;
  description: string;
  parentLocationName: string;
  filename: string;
  /** Tag del registro chiuso (backend: core/location/constants/locationTags.ts), separati da virgola. */
  tags?: string;
  /** JSON `[{ name, description }]`: le posizioni della chat. Vuoto per zone e quartieri. */
  positions?: string;
  // "prompt" esiste in locations.csv (prompt AI per local-tools/imagegen) ma NON
  // va a DB: volutamente non incluso in questa interfaccia/mapping.
}

// Marker sulla mappa di Londra (percentuale 0-100), impostati manualmente in passato
// via il tool management "Posiziona Mappa". mapPosition NON è in CSV: vive solo nel
// documento Location, quindi un --force (deleteMany + reinsert) lo perdeva silenziosamente.
// Persistiamo qui i valori noti così un reseed non li cancella più.
const MAP_POSITIONS: Record<string, { x: number; y: number }> = {
  'River Wards': { x: 74.67, y: 63.77 },
  'Central London': { x: 51.59, y: 39.59 },
  'East End': { x: 82.91, y: 39.41 },
  'West End': { x: 21.52, y: 49.1 },
  'Suburbs': { x: 85.5, y: 81.25 },
  'Countryside': { x: 85.34, y: 88.49 },
  'Westminster': { x: 46, y: 35 },
  'The City': { x: 58, y: 35 },
  'Covent Garden': { x: 46, y: 45 },
  'Bloomsbury': { x: 58, y: 45 },
  'Whitechapel': { x: 77, y: 45 },
  'Spitalfields': { x: 89, y: 45 },
  'Chinatown': { x: 85, y: 51 },
  'Mayfair': { x: 28.87, y: 44.73 },
  'Marylebone': { x: 28.81, y: 53.88 },
  'Paddington': { x: 13.61, y: 54.89 },
  'Hyde Park': { x: 16.27, y: 44.26 }
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[àáâãäå]/g, 'a')
    .replace(/[èéêë]/g, 'e')
    .replace(/[ìíîï]/g, 'i')
    .replace(/[òóôõö]/g, 'o')
    .replace(/[ùúûü]/g, 'u')
    .replace(/[ñ]/g, 'n')
    .replace(/[']/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function parseTags(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}

function shouldHaveShop(name: string): boolean {
  return ['London', 'Covent Garden'].includes(name);
}

async function seedLocations() {
  console.log('📍 Location Seeder\n');
  const { client, db } = await getConnection();

  try {
    const locationsCol = db.collection('locations');
    const force = process.argv.includes('--force');

    const existingCount = await locationsCol.countDocuments();
    if (existingCount > 0 && !force) {
      console.log(`   ℹ️  ${existingCount} locations already exist, skipping`);
      console.log('   💡 Use --force to re-seed\n');
      return;
    }

    if (existingCount > 0) {
      console.log(`   🗑️  Clearing ${existingCount} existing locations...`);
      await locationsCol.deleteMany({});
    }

    console.log('   📄 Reading locations from CSV...');
    const fileContent = readFileSync(CSV_PATH, 'utf-8');
    const records = parse(fileContent, {
      columns: true,
      skip_empty_lines: true,
      delimiter: ';',
      trim: true,
      relax_quotes: true,
    }) as LocationRow[];

    console.log(`   📊 Parsed ${records.length} locations from CSV\n`);

    const systemUserId = '000000000000000000000000';
    const createdLocations = new Map<string, any>();

    const rootLocations = records.filter(r => !r.parentLocationName);
    const districtLocations = records.filter(r =>
      r.parentLocationName && rootLocations.some(root => root.name === r.parentLocationName)
    );

    // A row is 'quartiere' if something else in the CSV has it as parent (it groups sub-locations),
    // 'location' if it's a leaf (chattable, no children). Depth-agnostic on purpose:
    // Central London/East End/West End have a quartiere tier between district and location;
    // River Wards/Suburbs/Countryside don't — their district's direct children are already leaves, and this
    // rule tags them 'location' automatically without hardcoding district names.
    const namesWithChildren = new Set(records.map(r => r.parentLocationName).filter(Boolean));

    type LocationLevel = 'root' | 'district' | 'quartiere' | 'location';

    async function createBatch(batch: LocationRow[], level: LocationLevel | 'auto', label: string) {
      console.log(`   🏗️  Creating ${batch.length} ${label}...`);
      let sortOrder = 0;

      for (const row of batch) {
        const parentDoc = row.parentLocationName ? createdLocations.get(row.parentLocationName) : null;

        if (row.parentLocationName && !parentDoc) {
          console.warn(`   ⚠️  Parent "${row.parentLocationName}" not found for "${row.name}", skipping`);
          continue;
        }

        const resolvedLevel: LocationLevel =
          level === 'auto' ? (namesWithChildren.has(row.name) ? 'quartiere' : 'location') : level;

        const doc = {
          name: row.name,
          slug: slugify(row.name),
          description: row.description,
          // Un nome file senza immagine darebbe un riquadro rotto: meglio nessuna immagine.
          image: row.filename && existsSync(join(IMAGES_DIR, row.filename)) ? row.filename : null,
          // Derivato dalla gerarchia: root e distretti non hanno un distretto; gli altri ereditano dal padre
          // (un quartiere sotto un distretto prende il nome del distretto, una location sotto un quartiere quello del distretto).
          district: resolvedLevel === 'root' || resolvedLevel === 'district' ? '' : (parentDoc?.locationLevel === 'district' ? parentDoc.name : (parentDoc?.district || '')),
          parentLocation: parentDoc?._id || undefined,
          locationLevel: resolvedLevel,
          tags: parseTags(row.tags),
          positions: row.positions ? JSON.parse(row.positions) : [],
          mapPosition: MAP_POSITIONS[row.name],
          sortOrder: sortOrder++,
          settings: {
            visible: true,
            // Zone e quartieri sono contenitori: la chat c'è solo nelle foglie (e in London).
            chat: resolvedLevel === 'location' || resolvedLevel === 'root',
            shop: shouldHaveShop(row.name),
            private: false
          },
          occupants: [],
          npcs: [],
          statistics: {
            totalVisits: 0,
            uniqueVisitors: 0,
            averageStayTime: 0,
            messagesExchanged: 0,
            peakHours: []
          },
          createdBy: systemUserId,
          createdAt: new Date(),
          updatedAt: new Date()
        };

        const result = await locationsCol.insertOne(doc);
        createdLocations.set(row.name, { ...doc, _id: result.insertedId });
      }
    }

    await createBatch(rootLocations, 'root', 'root locations');
    await createBatch(districtLocations, 'district', 'districts');

    const allSubLocations = records.filter(r =>
      r.parentLocationName &&
      !rootLocations.some(root => root.name === r.parentLocationName) &&
      !createdLocations.has(r.name)
    );

    let remaining = allSubLocations;
    let pass = 0;
    while (remaining.length > 0 && pass < 5) {
      pass++;
      const canCreate = remaining.filter(r => createdLocations.has(r.parentLocationName));
      const cannotCreate = remaining.filter(r => !createdLocations.has(r.parentLocationName));

      if (canCreate.length === 0) {
        console.warn(`   ⚠️  ${cannotCreate.length} locations have missing parents, skipping`);
        for (const r of cannotCreate) {
          console.warn(`      - "${r.name}" → parent "${r.parentLocationName}" not found`);
        }
        break;
      }

      await createBatch(canCreate, 'auto', `locations (pass ${pass})`);
      remaining = cannotCreate;
    }

    console.log(`\n   ✅ Created ${createdLocations.size} locations total\n`);

    const noImage = records.filter(r => r.filename && !existsSync(join(IMAGES_DIR, r.filename)));
    if (noImage.length > 0) console.log(`   🖼️  ${noImage.length} locations senza immagine (da generare con local-tools/imagegen)\n`);

    // Stats
    const stats = await locationsCol.aggregate([
      { $group: { _id: '$locationLevel', count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]).toArray();

    console.log('📊 Stats by level:');
    stats.forEach(s => console.log(`   ${s._id}: ${s.count}`));
    console.log('');

  } catch (error) {
    console.error('❌ Failed:', error);
    process.exit(1);
  } finally {
    await client.close();
    console.log('👋 Done');
  }
}

void seedLocations();
