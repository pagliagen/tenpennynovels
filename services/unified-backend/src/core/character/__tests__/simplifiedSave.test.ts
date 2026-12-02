import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { usesSimplifiedSave } from '../utils/simplifiedSave';

const master = (playerStatus: string, statusModified = false, isNew = false) =>
  usesSimplifiedSave({ characterType: 'pg_master', playerStatus, statusModified, isNew });

describe('usesSimplifiedSave', () => {
  it('PNG sempre, PG principale mai', () => {
    assert.equal(usesSimplifiedSave({ characterType: 'png', playerStatus: 'draft', statusModified: true, isNew: false }), true);
    assert.equal(usesSimplifiedSave({ characterType: 'pg_principale', playerStatus: 'approved', statusModified: false, isNew: false }), false);
  });

  it('PG master: creato approvato o salvato da approvato', () => {
    assert.equal(master('approved'), true);
    assert.equal(master('approved', true, true), true);
  });

  it('PG master: in bozza, in attesa o al cambio di stato segue il percorso completo', () => {
    assert.equal(master('draft'), false);
    assert.equal(master('pending', true), false);
    assert.equal(master('approved', true), false);
  });
});
