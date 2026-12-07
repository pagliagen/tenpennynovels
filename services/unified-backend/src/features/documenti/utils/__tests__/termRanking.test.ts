import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rankTermResults, type TermMatch } from '../termRanking';

type Item = TermMatch & { name: string };

const text = (name: string, vectorScore?: number): Item => ({ name, keywordHit: true, headingHit: false, vectorScore });
const heading = (name: string, vectorScore?: number): Item => ({ name, keywordHit: true, headingHit: true, vectorScore });
const meaning = (name: string, vectorScore: number): Item => ({ name, keywordHit: false, vectorScore });

const rank = (items: Item[]) => rankTermResults(items, item => item).map(item => item.name);

describe('rankTermResults', () => {
  it('mette prima l\'intestazione, poi il significato forte, poi il testo', () => {
    assert.deepEqual(
      rank([heading('titolo', 0.4), text('citata'), meaning('vicina', 0.68), meaning('vicinissima', 0.7), text('citata-forte', 0.62)]),
      ['titolo', 'vicinissima', 'vicina', 'citata-forte', 'citata']
    );
  });

  it('toglie le sezioni solo vicine e deboli quando la lista è già piena', () => {
    assert.deepEqual(
      rank([heading('a'), heading('b'), heading('c'), meaning('riempitivo', 0.49), meaning('rumore', 0.36)]),
      ['a', 'b', 'c']
    );
  });

  it('riempie fino a tre con le affini, in ordine di coseno', () => {
    assert.deepEqual(
      rank([text('citata'), meaning('x', 0.46), meaning('y', 0.49), meaning('z', 0.48), meaning('sotto', 0.44)]),
      ['citata', 'y', 'z']
    );
  });

  it('resta vuota se niente è abbastanza vicino', () => {
    assert.deepEqual(rank([meaning('a', 0.44), meaning('b', 0.3)]), []);
  });

  it('non tocca la lista se il worker non dice come ha trovato i risultati', () => {
    const items = [{ name: 'a' }, { name: 'b' }];
    assert.deepEqual(rankTermResults(items, () => ({})), items);
  });
});
