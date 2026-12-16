import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeCuriosities, sanitizeNotice, isHttpUrl, MAX_CURIOSITIES } from '../locationCuriosities';
import { isLocationDangerLevel, DEFAULT_LOCATION_DANGER, locationDangerList } from '../locationDanger';

const ok = { quote: ' Una lancetta… ', reference: 'Westminster | Parliament Square | Gli occhi della regina' };

test('curiosità valida: spazi tolti e campi estranei (anche _id) scartati', () => {
  const r = sanitizeCuriosities([{ ...ok, _id: 'x', extra: 1 }]);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.curiosities, [{ ...ok, quote: 'Una lancetta…' }]);
});

test('curiosità: riga a metà, troppo lunga, troppe o non-array = errore', () => {
  assert.equal(sanitizeCuriosities([{ ...ok, reference: '  ' }]).ok, false);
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

test('link esterno: solo http/https, vuoto = nessun link, il resto rifiutato', () => {
  const withSource = sanitizeCuriosities([{ ...ok, source: ' https://www.parliament.uk/x?y=1 ' }]);
  assert.ok(withSource.ok);
  if (withSource.ok) assert.equal(withSource.curiosities[0]?.source, 'https://www.parliament.uk/x?y=1');

  const blank = sanitizeCuriosities([{ ...ok, source: '   ' }]);
  assert.ok(blank.ok);
  if (blank.ok) assert.equal('source' in (blank.curiosities[0] ?? {}), false);

  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.org/a', 'non un url', `https://x.org/${'a'.repeat(500)}`]) {
    assert.equal(sanitizeCuriosities([{ ...ok, source: bad }]).ok, false, bad);
  }
  assert.equal(isHttpUrl('https://a.b'), true);
  assert.equal(isHttpUrl('javascript:1'), false);
});
