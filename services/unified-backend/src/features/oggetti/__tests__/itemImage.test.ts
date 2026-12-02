import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { itemImageUrl } from '../utils/itemImage';

describe('itemImageUrl', () => {
  it('compone il percorso dal nome del file, e imageUrl vince', () => {
    assert.equal(itemImageUrl({ image: 'fucile.webp' }), '/artifacts/items/fucile.webp');
    assert.equal(itemImageUrl({ imageUrl: 'https://cdn/x.png', image: 'fucile.webp' }), 'https://cdn/x.png');
    assert.equal(itemImageUrl({}), undefined);
    assert.equal(itemImageUrl(undefined), undefined);
  });
});
