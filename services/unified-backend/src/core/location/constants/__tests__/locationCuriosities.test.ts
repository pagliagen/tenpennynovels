import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeCuriosities, sanitizeNotice, MAX_CURIOSITIES } from '../locationCuriosities';
import { isLocationDangerLevel, DEFAULT_LOCATION_DANGER, locationDangerList } from '../locationDanger';

const ok = { quote: ' Una lancetta… ', district: 'Westminster', place: 'Parliament Square', title: 'Gli occhi della regina' };

test('curiosità valida: spazi tolti e campi estranei (anche _id) scartati', () => {
  const r = sanitizeCuriosities([{ ...ok, _id: 'x', extra: 1 }]);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.curiosities, [{ ...ok, quote: 'Una lancetta…' }]);
});

test('curiosità: riga a metà, troppo lunga, troppe o non-array = errore', () => {
  assert.equal(sanitizeCuriosities([{ ...ok, title: '  ' }]).ok, false);
  assert.equal(sanitizeCuriosities([{ ...ok, quote: 'x'.repeat(401) }]).ok, false);
  assert.equal(sanitizeCuriosities(Array.from({ length: MAX_CURIOSITIES + 1 }, () => ok)).ok, false);
  assert.equal(sanitizeCuriosities('no').ok, false);
  assert.deepEqual(sanitizeCuriosities([]), { ok: true, curiosities: [] });
});

test('nota: vuota = nessuna nota, oltre 300 caratteri o non testo = errore', () => {
  assert.deepEqual(sanitizeNotice(undefined), { ok: true, notice: '' });
  assert.deepEqual(sanitizeNotice('  Carrozze sospese '), { ok: true, notice: 'Carrozze sospese' });
  assert.equal(sanitizeNotice('x'.repeat(301)).ok, false);
  assert.equal(sanitizeNotice(5).ok, false);
});

test('pericolosità: registro chiuso, default «Zona sicura»', () => {
  assert.equal(isLocationDangerLevel('sicura'), true);
  assert.equal(isLocationDangerLevel('toString'), false);
  assert.equal(isLocationDangerLevel('Zona sicura'), false);
  assert.equal(DEFAULT_LOCATION_DANGER, 'sicura');
  assert.equal(locationDangerList()[0]?.label, 'Zona sicura');
});
