import type { LocationTreeNode } from '@/types/api/Location';

import { applyOrder, moveSibling, sortedSiblings } from './locationOrder';

const node = (_id: string, sortOrder: number, children: LocationTreeNode[] = []): LocationTreeNode => ({
  _id,
  name: _id,
  slug: _id,
  district: '',
  locationLevel: 'quartiere',
  parentId: null,
  sortOrder,
  visible: true,
  private: false,
  chat: false,
  shop: false,
  imageUrl: null,
  currentOccupants: 0,
  mapPosition: null,
  dangerLevel: 'sicura',
  notice: '',
  curiosities: [],
  children,
});

describe('locationOrder', () => {
  const q = [node('c', 9), node('a', 6), node('b', 7)];

  it('ordina per sortOrder senza toccare l\'originale', () => {
    expect(sortedSiblings(q).map((n) => n._id)).toEqual(['a', 'b', 'c']);
    expect(q.map((n) => n._id)).toEqual(['c', 'a', 'b']);
  });

  it('sposta di un posto, e dà null ai limiti', () => {
    expect(moveSibling(q, 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveSibling(q, 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(moveSibling(q, 'a', 'up')).toBeNull();
    expect(moveSibling(q, 'c', 'down')).toBeNull();
    expect(moveSibling(q, 'zzz', 'up')).toBeNull();
  });

  it('applica l\'ordine ai figli del padre giusto, rinumerando da 0', () => {
    const tree = [node('london', 0, [node('z1', 5, [node('a', 6), node('b', 7)]), node('z2', 6, [node('x', 8)])])];
    const out = applyOrder(tree, 'z1', ['b', 'a']);
    const z1 = out[0]?.children[0];
    expect(z1?.children.map((n) => [n._id, n.sortOrder])).toEqual([['b', 0], ['a', 1]]);
    expect(out[0]?.children[1]?.children.map((n) => n._id)).toEqual(['x']);
    expect(tree[0]?.children[0]?.children.map((n) => n._id)).toEqual(['a', 'b']);
  });

  it('riordina le zone (figli di Londra) e le radici', () => {
    const tree = [node('london', 0, [node('z1', 5), node('z2', 6)])];
    expect(applyOrder(tree, 'london', ['z2', 'z1'])[0]?.children.map((n) => n._id)).toEqual(['z2', 'z1']);
    expect(applyOrder([node('r1', 0), node('r2', 1)], null, ['r2', 'r1']).map((n) => n._id)).toEqual(['r2', 'r1']);
  });
});
