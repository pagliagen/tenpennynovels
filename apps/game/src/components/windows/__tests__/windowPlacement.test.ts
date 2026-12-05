// Esegui con: npx tsx --test src/components/windows/__tests__/windowPlacement.test.ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getNewWindowPosition } from '../windowPlacement';

type Point = { x: number; y: number };
const popup = { width: 792, height: 605 };
const sheet = { width: 1016, height: 584 };
const laptop = { width: 1280, height: 722 };

function openMany(count: number, size: typeof popup, viewport: typeof popup): Point[] {
  const open: Point[] = [];
  for (let i = 0; i < count; i++) open.push(getNewWindowPosition(size, viewport, open));
  return open;
}

describe('getNewWindowPosition', () => {
  const center = { x: 132, y: 69 };

  it('apre la prima finestra al centro', () => {
    assert.deepEqual(getNewWindowPosition(sheet, laptop, []), center);
  });

  it('sfalsa la seconda se la prima è ancora al centro, anche se mossa di poco', () => {
    assert.deepEqual(getNewWindowPosition(sheet, laptop, [center]), { x: 172, y: 97 });
    assert.deepEqual(getNewWindowPosition(sheet, laptop, [{ x: 140, y: 75 }]), { x: 172, y: 97 });
  });

  it('torna al centro se la prima è stata spostata', () => {
    assert.deepEqual(getNewWindowPosition(sheet, laptop, [{ x: 600, y: 10 }]), center);
  });

  const cases = [
    ['schede su portatile', sheet, laptop],
    ['popup su portatile', popup, laptop],
    ['popup su schermo grande', popup, { width: 1920, height: 1080 }]
  ] as const;

  for (const [name, size, viewport] of cases) {
    it(`con 20 finestre non esce dallo schermo e non ne sovrappone due: ${name}`, () => {
      const open = openMany(20, size, viewport);
      for (const { x, y } of open) {
        assert.ok(x >= 0 && y >= 0 && x + size.width <= viewport.width && y + size.height <= viewport.height, `${x},${y}`);
      }
      assert.equal(new Set(open.map((p) => `${p.x},${p.y}`)).size, 20);
    });
  }

  it('resta ancorata in alto a sinistra se la finestra è più grande dello schermo', () => {
    assert.deepEqual(openMany(3, sheet, { width: 800, height: 500 }), Array(3).fill({ x: 0, y: 0 }));
  });
});
