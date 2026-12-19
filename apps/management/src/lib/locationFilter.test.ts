import { filterTree } from './locationFilter';
import type { LocationTreeNode } from '@/types/api/Location';

const node = (id: string, over: Partial<LocationTreeNode>, children: LocationTreeNode[] = []): LocationTreeNode => ({
  _id: id, name: id, slug: id, district: '', locationLevel: 'location', parentId: null, sortOrder: 0,
  visible: true, private: false, chat: false, shop: false, imageUrl: null, currentOccupants: 0,
  mapPosition: null, dangerLevel: 'sicura', notice: '', curiosities: [], children, ...over
});

describe('filterTree', () => {
  const tree = [
    node('root', { locationLevel: 'root' }, [
      node('distretto', { locationLevel: 'district' }, [node('bar', { chat: true }), node('negozio', { shop: true })]),
      node('altro', { locationLevel: 'district' }, [node('muto', {})])
    ])
  ];

  it('senza filtro non nasconde nulla', () => {
    expect(filterTree(tree, 'all').shown).toBeNull();
  });

  it('mostra le corrispondenze e i loro antenati, non il resto', () => {
    const { shown, matching } = filterTree(tree, 'chat');
    expect([...matching]).toEqual(['bar']);
    expect(shown).toEqual(new Set(['root', 'distretto', 'bar']));
  });

  it("un filtro senza corrispondenze lascia l'albero vuoto", () => {
    expect(filterTree(tree, 'occupied').shown?.size).toBe(0);
  });
});
