import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AccessibleLocation } from '@/types/location';

import { buildQuickMap, drawCuriosity, shuffle, findPlace, normalizeText, paginate, searchQuickMap, toParagraphs } from '../quickMapModel';

let order = 0;
const loc = (over: Partial<AccessibleLocation> & Pick<AccessibleLocation, '_id' | 'name' | 'locationLevel'>): AccessibleLocation => ({
  slug: over.name.toLowerCase().replace(/\W+/g, '-'),
  description: `Descrizione di ${over.name}`,
  district: '',
  sortOrder: order++,
  occupants: [],
  hasChat: over.locationLevel === 'location',
  hasShop: false,
  isPrivate: false,
  createdAt: '',
  updatedAt: '',
  ...over,
}) as AccessibleLocation;

const cur = (reference: string, source?: string) => ({ quote: `Citazione ${reference}`, reference, ...(source ? { source } : {}) });

const DATA: AccessibleLocation[] = [
  loc({ _id: 'z2', name: 'West End', locationLevel: 'district' }),
  loc({ _id: 'z1', name: 'Central London', locationLevel: 'district', sortOrder: -5, curiosities: [cur('Central | Londra | Il fiume', 'https://www.parliament.uk/'), cur('Central | Londra | La nebbia')] }),
  loc({ _id: 'q1', name: 'Westminster', locationLevel: 'quartiere', parentLocation: 'z1' }),
  loc({ _id: 'q2', name: 'The City', locationLevel: 'quartiere', parentLocation: 'z1' }),
  loc({ _id: 'p1', name: 'Parliament Square', locationLevel: 'location', parentLocation: 'q1', curiosities: [cur('Westminster | Parliament Square | Gli occhi della regina', 'https://www.parliament.uk/')], notice: '  Carrozze sospese ', dangerLabel: 'Zona sicura' }),
  loc({ _id: 'p2', name: 'Westminster Abbey', locationLevel: 'location', parentLocation: 'q1' }),
  loc({ _id: 'p3', name: 'St. Paul’s Cathedral', locationLevel: 'location', parentLocation: 'q2', curiosities: [cur('The City | St. Paul | Cupola')] }),
  loc({ _id: 'z3', name: 'Suburbs', locationLevel: 'district', sortOrder: 99 }),
  loc({ _id: 'p4', name: 'Highgate Cemetery', locationLevel: 'location', parentLocation: 'z3' }),
  loc({ _id: 'x', name: 'Orfana', locationLevel: 'location', parentLocation: 'non-esiste' }),
];

test('zone ordinate per sortOrder, quartieri e location sotto di esse, orfane escluse', () => {
  const zones = buildQuickMap(DATA);
  assert.deepEqual(zones.map((z) => z.name), ['Central London', 'West End', 'Suburbs']);
  assert.deepEqual(zones[0]?.quarters.map((q) => q.name), ['Westminster', 'The City']);
  assert.deepEqual(zones[0]?.quarters[0]?.places.map((p) => p.name), ['Parliament Square', 'Westminster Abbey']);
  assert.equal(zones.flatMap((z) => z.quarters).flatMap((q) => q.places).some((p) => p._id === 'x'), false);
});

test('zona senza quartieri: un gruppo sintetico con le sue location; la nota è ripulita', () => {
  const zones = buildQuickMap(DATA);
  const suburbs = zones[2];
  assert.equal(suburbs?.quarters.length, 1);
  assert.equal(suburbs?.quarters[0]?.synthetic, true);
  assert.equal(suburbs?.quarters[0]?.places[0]?.name, 'Highgate Cemetery');
  assert.equal(zones[0]?.quarters[0]?.places[0]?.notice, 'Carrozze sospese');
  assert.equal(zones[0]?.quarters[0]?.places[1]?.notice, undefined);
});

test('le curiosità di una zona sono solo le sue, senza sommare quelle dei discendenti', () => {
  const [central] = buildQuickMap(DATA);
  assert.deepEqual(central?.curiosities.map((c) => c.reference), [
    'Central | Londra | Il fiume',
    'Central | Londra | La nebbia',
  ]);
  assert.equal(central?.curiosities[0]?.source, 'https://www.parliament.uk/');
  // Parliament Square e St. Paul hanno curiosità proprie, ma non entrano nella zona.
  assert.equal(buildQuickMap(DATA).find((z) => z.name === 'West End')?.curiosities.length, 0);
});

test('findPlace trova zona e quartiere di una location', () => {
  const zones = buildQuickMap(DATA);
  assert.equal(findPlace(zones, 'p3')?.quarter.name, 'The City');
  assert.equal(findPlace(zones, 'p4')?.zone.name, 'Suburbs');
  assert.equal(findPlace(zones, 'boh'), null);
  assert.equal(findPlace(zones, undefined), null);
});

test('ricerca: ignora accenti e apostrofi, un quartiere porta le sue location', () => {
  assert.equal(normalizeText('St. Paul’s Càthedral'), "st. paul's cathedral");
  const zones = buildQuickMap(DATA);
  assert.deepEqual(searchQuickMap(zones, 'paul’s').map((h) => h.name), ['St. Paul’s Cathedral']);
  assert.deepEqual(searchQuickMap(zones, 'CATHEDRAL')[0]?.kind, 'place');
  const westminster = searchQuickMap(zones, 'westminster');
  assert.deepEqual(westminster.map((h) => `${h.kind}:${h.name}`), ['quarter:Westminster', 'place:Parliament Square', 'place:Westminster Abbey']);
  assert.deepEqual(searchQuickMap(zones, 'suburbs').map((h) => h.name), ['Highgate Cemetery'], 'zona = gruppo sintetico: solo le location');
  assert.deepEqual(searchQuickMap(zones, '   '), []);
  assert.deepEqual(searchQuickMap(zones, 'zzz'), []);
});

test('paginazione e paragrafi', () => {
  const items = Array.from({ length: 25 }, (_, i) => i);
  assert.deepEqual(paginate(items, 2).items, [22, 23, 24]);
  assert.equal(paginate(items, 99).page, 2, 'pagina oltre la fine = ultima');
  assert.equal(paginate([], 0).pages, 1);
  assert.deepEqual(toParagraphs('Uno.\n\n  Due.\n'), ['Uno.', 'Due.']);
  assert.deepEqual(toParagraphs(undefined), []);
});

test('mazzo: nessuna ripetizione finché il mazzo non finisce, mai la stessa subito dopo', () => {
  const seq = () => 0.3;
  assert.deepEqual(drawCuriosity(0, null, []), { index: -1, deck: [] });
  assert.equal(drawCuriosity(1, 0, []).index, 0);
  let current: number | null = 0;
  let deck: number[] = [];
  const seen: number[] = [];
  for (let i = 0; i < 3; i++) {
    const r = drawCuriosity(4, current, deck, seq);
    assert.notEqual(r.index, current);
    seen.push(r.index);
    current = r.index;
    deck = r.deck;
  }
  assert.equal(new Set(seen).size, 3, 'tre pescate, tre curiosità diverse (la quarta è quella di partenza)');
  const next = drawCuriosity(4, current, deck, seq);
  assert.notEqual(next.index, current, 'a mazzo finito si rimescola senza ripetere la corrente');
});

test('shuffle: stessa roba in ordine diverso, originale intatto', () => {
  const src = [1, 2, 3, 4, 5, 6];
  const out = shuffle(src, () => 0);
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...out].sort(), src);
  assert.notDeepEqual(out, src, 'con random=0 l\'ordine cambia');
  assert.deepEqual(shuffle([], () => 0.5), []);
});
