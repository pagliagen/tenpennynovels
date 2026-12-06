/**
 *   cd services/unified-backend
 *   npx tsx --test src/features/documenti/utils/__tests__/searchJudge.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { judgeCacheKey, judgeRelevance, passesFallback, type JudgeDeps, type JudgeInput } from '../searchJudge';

const input = (id: string): JudgeInput => ({ id, title: 'Doc', heading: id, text: `testo ${id}` });

function deps(over: Partial<JudgeDeps> = {}): JudgeDeps & { posts: number; store: Map<string, string> } {
  const store = new Map<string, string>();
  const d = {
    posts: 0,
    store,
    isAvailable: async () => true,
    post: async () => { d.posts += 1; return { relevant: ['a'] }; },
    cacheGet: async (k: string) => store.get(k) ?? null,
    cacheSet: async (k: string, v: string) => { store.set(k, v); },
    warn: () => undefined,
    ...over,
  };
  return d as JudgeDeps & { posts: number; store: Map<string, string> };
}

describe('passesFallback', () => {
  it('per parola passa sempre, per significato solo da 0.55', () => {
    assert.equal(passesFallback({ keywordHit: true }), true);
    assert.equal(passesFallback({ keywordHit: false, vectorScore: 0.55 }), true);
    assert.equal(passesFallback({ keywordHit: false, vectorScore: 0.54 }), false);
    assert.equal(passesFallback({ keywordHit: false }), false);
  });
  it('un worker senza i campi nuovi non filtra', () => {
    assert.equal(passesFallback({}), true);
    assert.equal(passesFallback(undefined), true);
  });
});

describe('judgeCacheKey', () => {
  it('non dipende da maiuscole, spazi, punteggiatura finale né dall\'ordine dei risultati', () => {
    assert.equal(judgeCacheKey('Come si lotta?', ['a', 'b']), judgeCacheKey('  come  si lotta ', ['b', 'a']));
  });
  it('una domanda con migliaia di punti esclamativi non rallenta', () => {
    const start = Date.now();
    judgeCacheKey(`come si lotta${'!'.repeat(200_000)}x`, ['a']);
    assert.ok(Date.now() - start < 500);
  });
  it('cambia con la domanda o con i risultati', () => {
    assert.notEqual(judgeCacheKey('come si lotta', ['a']), judgeCacheKey('come si lotta', ['a', 'b']));
    assert.notEqual(judgeCacheKey('come si lotta', ['a']), judgeCacheKey('come si guarisce', ['a']));
  });
});

describe('judgeRelevance', () => {
  it('chiama il modello, tiene gli id pertinenti e mette in cache', async () => {
    const d = deps();
    assert.deepEqual(await judgeRelevance('q', [input('a'), input('b')], d), ['a']);
    assert.equal(d.posts, 1);
    assert.deepEqual(await judgeRelevance('q', [input('a'), input('b')], d), ['a']);
    assert.equal(d.posts, 1, 'la seconda volta viene dalla cache');
  });

  it('«nessuna sezione risponde» è un giudizio valido e si mette in cache', async () => {
    const d = deps({ post: async () => ({ relevant: [] }) });
    assert.deepEqual(await judgeRelevance('q', [input('a')], d), []);
    assert.equal(d.store.size, 1);
  });

  it('modello non disponibile o errore: null (si usa il ripiego), niente in cache', async () => {
    const off = deps({ isAvailable: async () => false });
    assert.equal(await judgeRelevance('q', [input('a')], off), null);
    assert.equal(off.posts, 0);

    const broken = deps({ post: async () => { throw new Error('timeout'); } });
    assert.equal(await judgeRelevance('q', [input('a')], broken), null);
    assert.equal(broken.store.size, 0);
  });

  it('la cache risponde anche a modello spento', async () => {
    const d = deps();
    await judgeRelevance('q', [input('a'), input('b')], d);
    d.isAvailable = async () => false;
    assert.deepEqual(await judgeRelevance('q', [input('a'), input('b')], d), ['a']);
  });

  it('id sconosciuti nella risposta si scartano; una risposta non valida è null', async () => {
    const odd = deps({ post: async () => ({ relevant: ['a', 'zzz'] }) });
    assert.deepEqual(await judgeRelevance('q', [input('a')], odd), ['a']);
    const bad = deps({ post: async () => ({ relevant: 'tutti' }) });
    assert.equal(await judgeRelevance('q', [input('a')], bad), null);
    const missing = deps({ post: async () => ({}) });
    assert.equal(await judgeRelevance('q', [input('a')], missing), null);
  });

  it('Redis giù non rompe la ricerca', async () => {
    const d = deps({ cacheGet: async () => { throw new Error('redis'); }, cacheSet: async () => { throw new Error('redis'); } });
    assert.deepEqual(await judgeRelevance('q', [input('a')], d), ['a']);
  });

  it('senza candidati non chiama nessuno', async () => {
    const d = deps();
    assert.deepEqual(await judgeRelevance('q', [], d), []);
    assert.equal(d.posts, 0);
  });
});
