import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createMasterNoteSchema, updateMasterNoteSchema } from '../utils/masterNoteInput';

describe('master note input', () => {
  it('una nota vuole titolo, data e testo; un danno il tipo e il testo', () => {
    const note = createMasterNoteSchema.parse({ category: 'general', title: ' A ', noteDate: '1895-11-26', content: 'x' });
    assert.equal(note.category === 'general' && note.title, 'A');
    assert.equal(createMasterNoteSchema.safeParse({ category: 'general', content: 'x' }).success, false);
    assert.equal(createMasterNoteSchema.safeParse({ category: 'damage', damageType: 'mental', content: 'x' }).success, true);
    assert.equal(createMasterNoteSchema.safeParse({ category: 'damage', content: 'x' }).success, false);
    assert.equal(createMasterNoteSchema.safeParse({ category: 'altro', content: 'x' }).success, false);
  });

  it('isPublic è opzionale (assente = non cambia) e deve essere un booleano', () => {
    assert.equal(updateMasterNoteSchema.damage.parse({ damageType: 'physical', content: 'x' }).isPublic, undefined);
    assert.equal(updateMasterNoteSchema.damage.parse({ damageType: 'physical', content: 'x', isPublic: true }).isPublic, true);
    assert.equal(createMasterNoteSchema.safeParse({ category: 'damage', damageType: 'mental', content: 'x', isPublic: 'si' }).success, false);
  });

  it('la modifica scarta i campi estranei e rifiuta date e operatori', () => {
    const out = updateMasterNoteSchema.damage.parse({ damageType: 'physical', content: 'x', category: 'general', authorName: 'y' });
    assert.deepEqual(Object.keys(out).sort(), ['content', 'damageType']);
    assert.equal(updateMasterNoteSchema.general.safeParse({ title: 'a', noteDate: 'ieri', content: 'x' }).success, false);
    assert.equal(updateMasterNoteSchema.general.safeParse({ title: { $ne: null }, noteDate: '1895-11-26', content: 'x' }).success, false);
  });
});
