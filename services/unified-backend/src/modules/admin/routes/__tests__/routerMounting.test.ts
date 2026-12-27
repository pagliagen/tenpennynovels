/**
 * I router admin montati su `/` condividono lo stesso percorso: un `router.use(...)` senza prefisso al loro
 * interno gira per ogni richiesta che li attraversa, anche per i router montati dopo.
 * Incidente 2026-12-19: `router.use(requireViewPermission('system.view_logs'))` in sessionManagementRoutes
 * negava a master e moderatori chat-logs, cdn, mail, moderation e record cancellati.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const routesDir = join(__dirname, '..');
const index = readFileSync(join(routesDir, 'index.ts'), 'utf8');

/** Nomi di variabile importati per i router montati su '/'. */
const rootMounted = [...index.matchAll(/router\.use\('\/',\s*(\w+)\)/g)].map((m) => m[1]!);

test('il controllo legge l’indice delle rotte', () => {
  assert.match(index, /router\.use\('\//);
});

for (const name of rootMounted) {
  test(`${name}: nessun router.use senza prefisso`, () => {
    const importLine = index.split('\n').find((l) => new RegExp(`import\\s+(\\{\\s*)?${name}\\b`).test(l));
    assert.ok(importLine, `import di ${name} non trovato`);
    const file = /from '\.\/(\w+)'/.exec(importLine!)![1]!;
    const source = readFileSync(join(routesDir, `${file}.ts`), 'utf8');
    const unscoped = source.split('\n').filter((l) => /^\s*router\.use\(\s*(?!['"\[]|OWN_PATHS)/.test(l));
    assert.deepEqual(unscoped, [], `${file}.ts ha router.use senza percorso: ${unscoped.join(' | ')}`);
  });
}
