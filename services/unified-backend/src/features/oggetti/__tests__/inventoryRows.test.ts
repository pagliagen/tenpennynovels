import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseQuantity, planEquip } from '../utils/inventoryRows';

const row = (isEquipped: boolean, quantity: number, customName?: string) => ({
  itemId: 'a',
  quantity,
  isEquipped,
  customName
});

describe('parseQuantity', () => {
  it('assente vale tutta la pila', () => assert.equal(parseQuantity(undefined, 3), 3));
  it('rifiuta zero, decimali, negativi ed eccessi', () => {
    for (const value of [0, -1, 1.5, 4, 'x']) assert.equal(parseQuantity(value, 3), null);
  });
});

describe('planEquip', () => {
  it('equipaggiare parte di una pila la divide', () => {
    const source = row(false, 3);
    assert.equal(planEquip([source], source, true, 1).kind, 'split');
    assert.equal(planEquip([source], source, true, 3).kind, 'flip');
  });

  it('si unisce alla pila gemella, non a una personalizzata', () => {
    const source = row(false, 2);
    const twin = row(true, 1);
    const other = row(true, 1, 'altro');
    const plan = planEquip([source, other, twin], source, true, 2);
    assert.equal(plan.kind === 'merge' && plan.into === twin && plan.removeSource, true);
    assert.equal(planEquip([source, other], source, true, 1).kind, 'split');
  });

  it('niente da fare se è già in quello stato', () => {
    const source = row(true, 1);
    assert.equal(planEquip([source], source, true, 1).kind, 'none');
  });
});
