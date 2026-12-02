import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { outfitSchema } from '../utils/outfitInput';

describe('outfit input', () => {
  it('vuole un nome; la descrizione è facoltativa; un URL esterno viene ignorato', () => {
    assert.deepEqual(outfitSchema.parse({ name: ' Abito ', imageUrl: 'https://esterno/x.jpg' }), { name: 'Abito', description: '' });
    assert.equal(outfitSchema.safeParse({ name: '  ' }).success, false);
    assert.equal(outfitSchema.safeParse({}).success, false);
  });
});
