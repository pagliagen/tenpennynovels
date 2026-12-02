import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applySkillPoints } from '../skillSpend';

describe('applySkillPoints', () => {
  it('somma i punti alle altre componenti', () => {
    assert.equal(applySkillPoints({ base: 20, occupationBonus: 10, manualPoints: 5 }, 4)?.total, 39);
  });

  it('non supera 99', () => {
    assert.equal(applySkillPoints({ base: 98 }, 1)?.total, 99);
    assert.equal(applySkillPoints({ base: 98 }, 2), null);
  });
});
