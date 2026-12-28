/**
 * `requireAdminAccess` dice solo «puoi entrare nel pannello»: senza un permesso, ogni rotta è aperta a
 * chiunque ci entri (incidenti 2026-12-19: occupazioni, posta, chat). Una rotta admin nuova deve avere
 * `requireViewPermission`/`requireGranularPermission`, sulla rotta o in un `router.use` del file.
 * Le eccezioni si dichiarano qui sotto, con il motivo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const src = join(__dirname, '../../../..');

/** Interi router senza permesso. */
const OPEN_FILES: Record<string, string> = {
  'features/corporazioni/routes/admin.ts': 'funzione ancora da definire',
  'modules/admin/routes/locationPropertyManagementRoutes.ts': 'alloggi: funzione ancora da definire',
};

/** Singole rotte senza permesso. */
const OPEN_ROUTES: Record<string, string[]> = {
  'modules/admin/routes/systemRoutes.ts': ['GET /feature-flags'],
  // I ticket si controllano per reparto: `router.param('id')` per le rotte con `:id`, il controller per queste.
  'features/tickets/routes/admin.ts': [
    'GET /dashboard',
    'GET /',
    'GET /my',
    'GET /department',
    'GET /department/:dept',
    'GET /staff',
    'POST /bulk-assign',
  ],
};

function routerFiles(): string[] {
  const own = join(src, 'modules/admin/routes');
  const files = readdirSync(own)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts')
    .map((f) => join(own, f));

  const features = join(src, 'features');
  for (const feature of readdirSync(features)) {
    const manifest = join(features, feature, 'manifest.ts');
    if (!existsSync(manifest)) continue;
    const source = readFileSync(manifest, 'utf8');
    for (const [, name] of source.matchAll(/scope: 'admin'[^}]*?router: (\w+)/g)) {
      const path = new RegExp(`import\\s+(?:\\{\\s*)?${name}\\b[^;]*from '\\./([^']+)'`).exec(source)?.[1];
      assert.ok(path, `${feature}: import di ${name} non trovato`);
      files.push(join(features, feature, `${path}.ts`));
    }
  }
  return [...new Set(files)];
}

/** Testo degli argomenti di una chiamata, contando le parentesi da quella aperta. */
function callBody(source: string, from: number): string {
  let depth = 1;
  let i = from;
  for (; depth > 0 && i < source.length; i++) {
    if (source[i] === '(') depth++;
    else if (source[i] === ')') depth--;
  }
  return source.slice(from, i);
}

function inspect(source: string): { routes: number; unguarded: string[] } {
  // Anche tramite alias: `const manageCategories = AdminAuthMiddleware.requireGranularPermission(...)`.
  const aliases = [...source.matchAll(/const (\w+)\s*=\s*\[?\s*(?:AdminAuthMiddleware\.)?require(?:View|Granular)Permission/g)];
  const guard = new RegExp(['require(View|Granular)Permission', ...aliases.map((a) => `\\b${a[1]}\\b`)].join('|'));
  const globalGuard = [...source.matchAll(/^\s*\w*[rR]outer\.use\(/gm)].some((m) =>
    guard.test(callBody(source, m.index + m[0].length)),
  );
  const matches = [...source.matchAll(/^\s*\w*[rR]outer\.(get|post|put|patch|delete)\(/gm)];
  const unguarded = matches.flatMap((m) => {
    const body = callBody(source, m.index + m[0].length);
    if (globalGuard || guard.test(body)) return [];
    return [`${m[1]!.toUpperCase()} ${/['"`]([^'"`]*)['"`]/.exec(body)?.[1] ?? '?'}`];
  });
  return { routes: matches.length, unguarded };
}

const files = routerFiles();
const names = files.map((f) => relative(src, f));

test('le eccezioni puntano a router che esistono', () => {
  for (const name of [...Object.keys(OPEN_FILES), ...Object.keys(OPEN_ROUTES)]) {
    assert.ok(names.includes(name), `${name} non è più un router admin: togli l'eccezione`);
  }
});

for (const file of files) {
  const name = relative(src, file);
  test(`${name}: accesso al pannello e permesso su ogni rotta`, () => {
    const source = readFileSync(file, 'utf8');
    const { routes, unguarded } = inspect(source);
    assert.ok(routes > 0, 'nessuna rotta riconosciuta: il test non sta controllando questo file');
    assert.match(source, /requireAdminAccess/);

    if (name in OPEN_FILES) {
      assert.ok(unguarded.length > 0, 'ora ha i permessi: togli l’eccezione');
      return;
    }
    const byParam = name === 'features/tickets/routes/admin.ts';
    const open = unguarded.filter((r) => !(byParam && r.includes('/:id')));
    // Uguaglianza, non inclusione: un'eccezione diventata inutile va tolta.
    assert.deepEqual(open.sort(), [...(OPEN_ROUTES[name] ?? [])].sort());
  });
}

test('i ticket con :id restano coperti dal controllo di reparto', () => {
  const source = readFileSync(join(src, 'features/tickets/routes/admin.ts'), 'utf8');
  assert.match(source, /router\.param\('id'[\s\S]*?canAccessDepartment/);
});
