import test from 'node:test';
import assert from 'node:assert/strict';
import { richPlainText, resolveCatalogDescription, sanitizePositions, sanitizeRichText } from '../locationRichText';

const CDN = 'https://cdn.example.com';
const LIM = { text: 50, html: 500 };

test('richPlainText conserva paragrafi e a capo', () => {
  assert.equal(richPlainText('<p>Uno</p><p>Due<br>tre</p>'), 'Uno\nDue\ntre');
  assert.equal(richPlainText('<p>a &amp; b</p>'), 'a & b');
});

test('con html il testo semplice si ricava da lì e si sanifica', () => {
  const r = sanitizeRichText({ text: 'ignorato', html: '<p>Ciao <script>x()</script><b>mondo</b></p>' }, LIM, 'Descrizione', CDN);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.text, 'Ciao mondo');
    assert.ok(!r.html.includes('script'));
  }
});

test('senza html vale il testo semplice e html resta vuoto', () => {
  const r = sanitizeRichText({ text: '  ciao  ' }, LIM, 'Descrizione', CDN);
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.text, 'ciao'); assert.equal(r.html, ''); }
});

test('il limite si conta sul testo visibile, non sull\'html', () => {
  const longHtml = `<p><span style="color:#8b0000">${'a'.repeat(40)}</span></p>`;
  assert.ok(sanitizeRichText({ html: longHtml }, LIM, 'D', CDN).ok);
  assert.equal(sanitizeRichText({ html: `<p>${'a'.repeat(60)}</p>` }, LIM, 'D', CDN).ok, false);
});

test('immagini fuori dalla CDN spariscono', () => {
  const r = sanitizeRichText({ html: '<p>x<img src="https://evil.com/a.png"></p>' }, LIM, 'D', CDN);
  assert.ok(r.ok);
  if (r.ok) assert.ok(!r.html.includes('img'));
});

test('posizioni: nome obbligatorio, campi estranei scartati, descrizione derivata', () => {
  assert.equal(sanitizePositions([{ name: '' }], CDN).ok, false);
  const r = sanitizePositions([{ name: 'Bancone', foo: 1, descriptionHtml: '<p>Legno <i>scuro</i></p>' }], CDN);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(Object.keys(r.positions[0] ?? {}).sort(), ['description', 'descriptionHtml', 'name']);
    assert.equal(r.positions[0]?.description, 'Legno scuro');
  }
});

test('richPlainText non lascia tag con annidamenti insidiosi', () => {
  const out = richPlainText('<p><<script>script>alert(1)<</script>/script></p>');
  assert.ok(!/<script/i.test(out));
});

test('resolveCatalogDescription: in modifica senza campi non tocca nulla, con testo vuoto rifiuta', () => {
  assert.deepEqual(resolveCatalogDescription(undefined, undefined, 'https://cdn.example', false), { ok: true, value: null });
  const vuota = resolveCatalogDescription('   ', undefined, 'https://cdn.example', false);
  assert.equal(vuota.ok, false);
  const creaSenza = resolveCatalogDescription(undefined, undefined, 'https://cdn.example', true);
  assert.equal(creaSenza.ok, false);
});

test('resolveCatalogDescription: ricava il testo semplice dall\'HTML e lo sanifica', () => {
  const r = resolveCatalogDescription('', '<p>Ciao <strong>mondo</strong><script>x</script></p>', 'https://cdn.example', true);
  assert.ok(r.ok && r.value);
  if (r.ok && r.value) {
    assert.equal(r.value.description, 'Ciao mondo');
    assert.ok(!r.value.descriptionHtml.includes('<script'));
  }
});
