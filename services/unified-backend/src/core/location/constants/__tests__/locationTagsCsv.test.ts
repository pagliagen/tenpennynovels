/**
 * I tag nel CSV dei seeder (che non può importare il backend) devono stare nel registro:
 * un refuso lì diventerebbe un luogo che il bot non sa trovare.
 *
 *   cd services/unified-backend
 *   npx tsx --test src/core/location/constants/__tests__/locationTagsCsv.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { sanitizeLocationTags } from '../locationTags';

const CSV = join(__dirname, '../../../../../../../scripts/seeders/data/locations.csv');

// Le descrizioni vanno a capo dentro le virgolette: si legge il file intero, non riga per riga.
function rows(): Record<string, string>[] {
  const records: string[][] = [[]];
  for (const m of readFileSync(CSV, 'utf8').matchAll(/"((?:[^"]|"")*)"(;|\r?\n|$)/g)) {
    records[records.length - 1]!.push((m[1] ?? '').replace(/""/g, '"'));
    if (m[2] !== ';') records.push([]);
  }
  const [header = [], ...lines] = records.filter((r) => r.length > 0);
  return lines.map((l) => Object.fromEntries(l.map((v, i) => [header[i] ?? `c${i}`, v])));
}

describe('locations.csv: colonna tags', () => {
  const all = rows();
  const parents = new Set(all.map((r) => r['parentLocationName']).filter(Boolean));
  const leaves = all.filter((r) => !parents.has(r['name'] ?? ''));

  it('ha la colonna e solo tag del registro', () => {
    assert.ok(all.length > 50 && 'tags' in (all[0] ?? {}));
    for (const row of all) {
      const raw = (row['tags'] ?? '').split(',').filter(Boolean);
      const { invalid } = sanitizeLocationTags(raw);
      assert.deepEqual(invalid, [], `${row['name']}: ${invalid.join(', ')}`);
    }
  });

  it('ogni location foglia (quella a cui si arriva in chat) ha almeno un tag', () => {
    const untagged = leaves.filter((r) => !(r['tags'] ?? '').trim()).map((r) => r['name']);
    assert.deepEqual(untagged, []);
  });

  it('descrizioni e posizioni stanno nei limiti del modello Location', () => {
    for (const row of all) {
      assert.ok((row['description'] ?? '').length <= 4000, `${row['name']}: descrizione troppo lunga`);
      const positions = JSON.parse(row['positions'] || '[]') as { name: string; description: string }[];
      assert.equal(positions.length > 0, !parents.has(row['name'] ?? ''), `${row['name']}: posizioni`);
      for (const p of positions) {
        assert.ok(p.name.length <= 50 && p.description.length <= 500, `${row['name']} / ${p.name}`);
      }
    }
  });
});
