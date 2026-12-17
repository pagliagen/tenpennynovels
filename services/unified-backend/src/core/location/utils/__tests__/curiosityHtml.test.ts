import { test } from 'node:test';
import assert from 'node:assert/strict';
import { curiosityPlainText, sanitizeCuriosityHtml } from '../curiosityHtml';
import { sanitizeCuriosities } from '../../constants/locationCuriosities';

const CDN = 'https://cdn.example.com';
const ref = 'Westminster | Parliament Square | Gli occhi della regina';

test('stili ammessi restano, tutto il resto sparisce', () => {
  const out = sanitizeCuriosityHtml(
    '<p style="text-align:center;position:fixed"><span style="color:#8b0000;font-size:24px;background:red">Ciao</span><script>alert(1)</script><b onclick="x()">B</b></p>',
    CDN
  );
  assert.equal(out, '<p style="text-align:center"><span style="color:#8b0000;font-size:24px">Ciao</span><b>B</b></p>');
});

test('colore riscritto dal browser come rgb(): si riporta a esadecimale e resta', () => {
  assert.equal(
    sanitizeCuriosityHtml('<span style="color: rgb(139, 0, 0); font-size: 18px">x</span>', CDN),
    '<span style="color:#8b0000;font-size:18px">x</span>'
  );
  // Un rgb fuori palette resta fuori: la normalizzazione non allarga la lista.
  assert.equal(sanitizeCuriosityHtml('<span style="color: rgb(1, 2, 3)">x</span>', CDN), '<span>x</span>');
});

test('colori e dimensioni fuori dal registro sono scartati', () => {
  assert.equal(sanitizeCuriosityHtml('<span style="color:#ff00ff;font-size:99px">x</span>', CDN), '<span>x</span>');
});

test('immagine: solo dalla CDN, cartella locations', () => {
  const ok = `<p><img src="${CDN}/locations/abc/foto.webp" alt="a"></p>`;
  assert.ok(sanitizeCuriosityHtml(ok, CDN).includes('<img'));
  assert.ok(!sanitizeCuriosityHtml('<p><img src="https://evil.example/x.png"></p>', CDN).includes('<img'));
  assert.ok(!sanitizeCuriosityHtml(`<p><img src="${CDN}/characters/abc/foto.webp"></p>`, CDN).includes('<img'));
  assert.ok(!sanitizeCuriosityHtml('<p><img src="javascript:alert(1)"></p>', CDN).includes('<img'));
});

test('immagine: la larghezza (px, 20-1200) resta, l\'altezza e i valori strani no', () => {
  const src = `${CDN}/locations/abc/foto.webp`;
  assert.ok(sanitizeCuriosityHtml(`<img src="${src}" width="180" height="90">`, CDN).includes('width="180"'));
  assert.ok(!sanitizeCuriosityHtml(`<img src="${src}" width="180" height="90">`, CDN).includes('height'));
  assert.ok(!sanitizeCuriosityHtml(`<img src="${src}" width="99999">`, CDN).includes('width'));
  assert.ok(!sanitizeCuriosityHtml(`<img src="${src}" width="10">`, CDN).includes('width'));
  assert.ok(!sanitizeCuriosityHtml(`<img src="${src}" width="50%">`, CDN).includes('width'));
});

test('link: solo https e sempre con rel sicuro', () => {
  assert.ok(sanitizeCuriosityHtml('<a href="https://a.it">x</a>', CDN).includes('rel="noopener noreferrer"'));
  assert.ok(!sanitizeCuriosityHtml('<a href="javascript:alert(1)">x</a>', CDN).includes('href'));
});

test('testo semplice: senza tag, paragrafi separati, entità decodificate', () => {
  assert.equal(curiosityPlainText('<p>Uno &amp; due</p><p>tre<br>quattro <img src="x"></p>'), 'Uno & due tre quattro');
});

test('sanitizeCuriosities: con quoteHtml il testo semplice si ricava da lì', () => {
  const r = sanitizeCuriosities([{ quote: 'ignorato', quoteHtml: '<p><b>Una</b> lancetta</p>', reference: ref }], CDN);
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.curiosities, [{ quote: 'Una lancetta', quoteHtml: '<p><b>Una</b> lancetta</p>', reference: ref }]);
});

test('sanitizeCuriosities: il limite di 400 vale sul testo visibile, non sul markup', () => {
  const longMarkup = `<p>${'<b>a</b>'.repeat(120)}</p>`; // 120 caratteri visibili, ~900 di HTML
  assert.ok(sanitizeCuriosities([{ quote: '', quoteHtml: longMarkup, reference: ref }], CDN).ok);
  assert.equal(sanitizeCuriosities([{ quote: '', quoteHtml: `<p>${'a'.repeat(401)}</p>`, reference: ref }], CDN).ok, false);
});

test('sanitizeCuriosities: una citazione fatta solo di immagine esterna (nessun testo) è rifiutata', () => {
  assert.equal(sanitizeCuriosities([{ quote: '', quoteHtml: '<p><img src="https://evil.example/x.png"></p>', reference: ref }], CDN).ok, false);
});
