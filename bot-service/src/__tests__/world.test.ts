import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPlaces, hereInfo } from '../world/places';
import { clipToSentence, rankLore, selectLore, type LorePassage } from '../world/lore';
import { feelsLike, mapWeatherCode, toBotEnvironment, WeatherSource } from '../world/weather';
import { newsStatus } from '../world/news';
import { PLACE_TAG_LIST, placeTagOptions } from '../world/tags';
import type { LoreSection, Place } from '../world/types';

const place = (over: Partial<Place> & { _id: string }): Place => ({ name: over._id, slug: over._id, description: 'd', level: 'location', parentId: null, tags: [], notice: null, curiosities: [], ...over });

// città → East End (distretto) → Stepney (quartiere) → {Rusty Anchor, Mayflower Inn}; Soho (distretto) → Pub Soho; Hyde (distretto) → Park
const WORLD: Place[] = [
  place({ _id: 'city', level: 'root' }),
  place({ _id: 'east', name: 'East End', level: 'district', parentId: 'city' }),
  place({ _id: 'stepney', name: 'Stepney', level: 'quartiere', parentId: 'east' }),
  place({ _id: 'rusty', name: 'Rusty Anchor', parentId: 'stepney', tags: ['taverna', 'alloggio'], notice: 'Chiuso lunedì', curiosities: [{ quote: 'Qui bevve un re.', reference: 'storia' }] }),
  place({ _id: 'may', name: 'Mayflower Inn', parentId: 'stepney', tags: ['alloggio'] }),
  place({ _id: 'soho', name: 'Soho', level: 'district', parentId: 'city' }),
  place({ _id: 'pubsoho', name: 'Pub Soho', parentId: 'soho', tags: ['taverna'] }),
  place({ _id: 'hyde', name: 'Hyde', level: 'district', parentId: 'city' }),
  place({ _id: 'park', name: 'Hyde Park', parentId: 'hyde', tags: ['parco'], description: 'x'.repeat(400) }),
];

test('luoghi: per tag, ordinati per vicinanza; il luogo corrente prima di tutti', () => {
  const r = findPlaces(WORLD, { tags: ['taverna', 'alloggio'], fromLocationId: 'rusty', knownDistricts: [] });
  assert.deepEqual(r.map((p) => [p.name, p.proximity, p.isCurrent]), [
    ['Rusty Anchor', 'here', true], ['Mayflower Inn', 'here', false], ['Pub Soho', 'far', false],
  ]);
  assert.equal(r[0]!.quartiere, 'Stepney');
  assert.equal(r[0]!.district, 'East End');
});

test('luoghi: `knows` rende «vicino» un distretto lontano; il nome cerca anche a metà parola', () => {
  assert.equal(findPlaces(WORLD, { tags: ['taverna'], fromLocationId: 'rusty', knownDistricts: ['soho'] }).find((p) => p.name === 'Pub Soho')!.proximity, 'near');
  assert.deepEqual(findPlaces(WORLD, { tags: [], name: 'mayfl', fromLocationId: 'rusty', knownDistricts: [] }).map((p) => p.name), ['Mayflower Inn']);
});

test('luoghi: niente richiesta = niente luoghi; nome troppo corto ignorato; distretti e quartieri mai elencati; descrizioni tagliate', () => {
  assert.deepEqual(findPlaces(WORLD, { tags: [], fromLocationId: 'rusty', knownDistricts: [] }), []);
  assert.deepEqual(findPlaces(WORLD, { tags: [], name: 'ab', fromLocationId: 'rusty', knownDistricts: [] }), []);
  assert.deepEqual(findPlaces(WORLD, { tags: [], name: 'Stepney', fromLocationId: 'rusty', knownDistricts: [] }), [], 'un quartiere non è un luogo da nominare');
  assert.ok(findPlaces(WORLD, { tags: ['parco'], fromLocationId: 'rusty', knownDistricts: [] })[0]!.description.length <= 222);
});

test('luoghi: al massimo 5', () => {
  const many = [...WORLD, ...Array.from({ length: 9 }, (_, i) => place({ _id: `t${i}`, parentId: 'stepney', tags: ['taverna'] }))];
  assert.equal(findPlaces(many, { tags: ['taverna'], fromLocationId: 'rusty', knownDistricts: [] }).length, 5);
});

test('«qui»: avviso e curiosità solo del luogo in cui si trova, mai di un altro', () => {
  assert.deepEqual(hereInfo(WORLD, 'rusty'), { notice: 'Chiuso lunedì', curiosities: [{ quote: 'Qui bevve un re.', reference: 'storia' }] });
  assert.deepEqual(hereInfo(WORLD, 'may'), { notice: null, curiosities: [] });
  assert.deepEqual(hereInfo(WORLD, 'inesistente'), { notice: null, curiosities: [] });
});

const sec = (id: string, doc: string, embedding: number[]): LoreSection => ({ _id: id, documentId: doc, title: doc, heading: id, text: `${id}. `.repeat(30), embedding, embedModel: 'm' });

test('lore: ordina per coseno; sotto soglia = «non coperto»; un passaggio per documento; frase intera', () => {
  const sections = [sec('a1', 'A', [1, 0]), sec('a2', 'A', [0.9, 0.1]), sec('b1', 'B', [0.8, 0.6]), sec('c1', 'C', [0, 1])];
  const ranked = rankLore(sections, [1, 0]);
  assert.deepEqual(ranked.map((r) => r.heading), ['a1', 'a2', 'b1', 'c1']);
  const lore = selectLore(ranked, 0.5);
  assert.equal(lore.covered, true);
  assert.deepEqual(lore.passages.map((p) => p.title), ['A', 'B'], 'max 2, uno per documento');
  assert.deepEqual(selectLore(rankLore(sections, [-1, 0]), 0.5), { covered: false, passages: [] });
  assert.deepEqual(selectLore([], 0.5), { covered: false, passages: [] });
});

test('lore: il testo è tagliato a una frase intera, mai a metà', () => {
  const t = 'Prima frase intera. Seconda frase che continua a lungo e non finisce qui';
  assert.equal(clipToSentence(t, 40), 'Prima frase intera.');
  assert.equal(clipToSentence('corto', 40), 'corto');
});

test('meteo: codici WMO → condizioni; la neve è pioggia; sensazione senza numeri', () => {
  assert.deepEqual([0, 2, 45, 61, 73, 95, 10].map(mapWeatherCode), ['clear', 'cloudy', 'fog', 'rain', 'rain', 'rain', 'fog']);
  assert.equal(feelsLike(1), 'fa un freddo gelido');
  assert.equal(feelsLike(21), 'fa caldo');
  const env = toBotEnvironment('rain', 8);
  assert.deepEqual([env.description, env.feel], ['piove', 'fa freddo']);
  assert.ok(!/\d/.test(env.feel), 'mai un numero');
});

test('meteo: disattivato = il bot non lo sa; forzato a mano vince su tutto; se la rete fallisce non si inventa nulla', async () => {
  assert.equal(await new WeatherSource(false).current(), null);
  const down = new WeatherSource(true, (async () => { throw new Error('rete'); }) as typeof fetch);
  assert.equal(await down.current(), null);
  down.override('fog', 3);
  assert.equal((await down.current())!.description, "c'è nebbia");
  assert.equal(down.forcedCondition, 'fog');
  down.override(null);
  assert.equal(await down.current(), null);
});

test('meteo: lo stesso risultato dalla rete viene tenuto in cache', async () => {
  let calls = 0;
  const ok = (async () => { calls++; return { ok: true, json: async () => ({ current: { temperature_2m: 5, weather_code: 63 } }) }; }) as unknown as typeof fetch;
  const w = new WeatherSource(true, ok);
  assert.equal((await w.current())!.description, 'piove');
  await w.current();
  assert.equal(calls, 1);
});

test('notizie: inizio incluso, fine esclusa, senza fine non scade', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  const d = (s: string) => new Date(s);
  assert.equal(newsStatus({ startsAt: now, endsAt: null }, now), 'active');
  assert.equal(newsStatus({ startsAt: d('2026-12-20'), endsAt: null }, now), 'scheduled');
  assert.equal(newsStatus({ startsAt: d('2026-12-01'), endsAt: now }, now), 'expired');
  assert.equal(newsStatus({ startsAt: d('2026-12-01'), endsAt: d('2026-12-25') }, now), 'active');
});

test('tag: elenco chiuso, ognuno con etichetta e significato', () => {
  assert.equal(PLACE_TAG_LIST.length, 18);
  for (const t of placeTagOptions()) assert.ok(t.label && t.hint.length > 10, t.tag);
});

// Il tipo `LorePassage` è usato dai chiamanti: l'import resta verificato dal compilatore.
export type _Check = LorePassage;
