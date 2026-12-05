/**
 * Esecuzione: npx tsx --test src/lib/__tests__/loadStaticDetail.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadStaticDetail } from '../loadStaticDetail';

const context = { type: 'regolamento', path: 'a/b' };
const failing = (times: number, statusCode = 400) => {
  let calls = 0;
  return () =>
    calls++ < times ? Promise.reject(Object.assign(new Error('boom'), { statusCode })) : Promise.resolve('ok');
};

void test('un errore passeggero si ritenta', async () => {
  const result = await loadStaticDetail(failing(2), context, { isBuild: false, delaysMs: [0, 0] });
  assert.deepEqual(result, { props: { data: 'ok' }, revalidate: 3600 });
});

void test('a sito acceso un errore persistente si rilancia, non diventa una pagina', async () => {
  await assert.rejects(loadStaticDetail(failing(9), context, { isBuild: false, delaysMs: [0] }), /boom/);
});

void test('in build resta la pagina di errore che si rigenera', async () => {
  const result = await loadStaticDetail(failing(9), context, { isBuild: true, delaysMs: [] });
  assert.ok('props' in result && 'revalidate' in result && result.revalidate === 60);
});

void test('404 resta 404 senza ritentare', async () => {
  const result = await loadStaticDetail(failing(1, 404), context, { isBuild: false, delaysMs: [0] });
  assert.deepEqual(result, { notFound: true });
});
