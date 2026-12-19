import type { LocationTreeNode } from '@/types/api/Location';

import { flattenLocations, patchNode } from './locationDescriptive';

const node = (
  _id: string,
  sortOrder: number,
  extra: Partial<LocationTreeNode> = {},
  children: LocationTreeNode[] = []
): LocationTreeNode => ({
  _id,
  name: _id,
  slug: _id,
  district: '',
  locationLevel: 'location',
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
  ...extra
});

const tree = [
  node('b', 1, { locationLevel: 'root' }, [node('b2', 2), node('b1', 1, { notice: 'Strada chiusa' })]),
  node('a', 0, { locationLevel: 'root' })
];

describe('locationDescriptive', () => {
  it('appiattisce in ordine di visita con il percorso dei padri', () => {
    expect(flattenLocations(tree).map((r) => [r._id, r.path])).toEqual([
      ['a', ''],
      ['b', ''],
      ['b1', 'b'],
      ['b2', 'b']
    ]);
  });

  it('applica la modifica al solo nodo indicato, senza toccare l\'originale', () => {
    const next = patchNode(tree, 'b1', { dangerLevel: 'pericolosa', notice: '' });
    const b1 = flattenLocations(next).find((r) => r._id === 'b1');
    expect(b1).toMatchObject({ dangerLevel: 'pericolosa', notice: '' });
    expect(flattenLocations(tree).find((r) => r._id === 'b1')?.notice).toBe('Strada chiusa');
    expect(next[1]).toBe(tree[1]);
  });

});
