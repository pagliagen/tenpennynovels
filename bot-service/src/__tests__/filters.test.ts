import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLoreSections, isPublicLoreDocument, isPublicPerson, isPublicPlace, toNews, toPerson, toPlace } from '../sync/filters';
import { stripGameMeta } from '../sync/gameMeta';

test('un luogo privato o non visibile non entra (nemmeno il nome)', () => {
  const base = { locationLevel: 'location' };
  assert.equal(isPublicPlace({ ...base, settings: { visible: true, private: false } }), true);
  assert.equal(isPublicPlace({ ...base, settings: { visible: true, private: true } }), false);
  assert.equal(isPublicPlace({ ...base, settings: { visible: false } }), false);
  assert.equal(isPublicPlace({ ...base }), false, 'senza impostazioni: default-deny');
  assert.equal(isPublicPlace({ locationLevel: 'altro', settings: { visible: true } }), false, 'livello sconosciuto');
});

test('il luogo copia solo i campi previsti, e delle curiosità solo testo e riferimento', () => {
  const p = toPlace({
    _id: 'a1', name: ' Docks ', slug: 'docks', description: 'd', locationLevel: 'location', parentLocation: 'b2', tags: ['porto', 7],
    notice: '  ', dangerLevel: 'pericolosa', createdBy: 'x', occupants: ['y'],
    curiosities: [{ quote: 'q', reference: 'r', quoteHtml: '<b>x</b>', source: 'https://x' }, { quote: '', reference: 'senza testo' }],
  });
  assert.deepEqual(p, { _id: 'a1', name: 'Docks', slug: 'docks', description: 'd', level: 'location', parentId: 'b2', tags: ['porto'], notice: null, curiosities: [{ quote: 'q', reference: 'r' }] });
  assert.equal('dangerLevel' in p, false);
});

test('la persona: whitelist; età reale, background e note non escono mai', () => {
  const doc = {
    _id: 'p1', name: 'Tibbi', surname: 'Hawthorne', playerStatus: 'approved', gender: 'female', apparentAge: 28, age: 41,
    birthDate: '1854-01-01', background: 'segreto', privateDescription: 'riservato', hiddenMarks: 'cicatrice', criminalRecord: 'sì',
    physicalDescription: 'alta', publicDescription: '  ', height: '170', characterType: 'pg_master', currentLocation: 'x', userId: 'u',
  };
  const out = toPerson(doc);
  assert.deepEqual(out, { _id: 'p1', name: 'Tibbi', surname: 'Hawthorne', gender: 'female', apparentAge: 28, physicalDescription: 'alta', height: '170' });
  const text = JSON.stringify(out);
  for (const leak of ['41', 'segreto', 'riservato', 'cicatrice', 'pg_master', '1854']) assert.equal(text.includes(leak), false, leak);
});

test('solo i personaggi approvati sono «persone»', () => {
  assert.equal(isPublicPerson({ playerStatus: 'approved' }), true);
  for (const s of ['draft', 'pending', 'rejected', undefined]) assert.equal(isPublicPerson({ playerStatus: s }), false);
});

test('notizie: servono testo e data di inizio; la fine è facoltativa', () => {
  const d = new Date('2026-12-01');
  assert.equal(toNews({ _id: 'n', text: ' ciao ', startsAt: d })?.endsAt, null);
  assert.equal(toNews({ _id: 'n', text: '', startsAt: d }), null);
  assert.equal(toNews({ _id: 'n', text: 'x', startsAt: 'ieri' }), null);
});

test('lore: solo ambientazione pubblicata, visibile, pubblica e non eliminata', () => {
  const ok = { type: 'ambientazione', isPublic: true, isDraft: false, visible: true };
  assert.equal(isPublicLoreDocument(ok), true);
  assert.equal(isPublicLoreDocument({ ...ok, type: 'regolamento' }), false);
  assert.equal(isPublicLoreDocument({ ...ok, type: 'manuale-master' }), false);
  assert.equal(isPublicLoreDocument({ ...ok, isPublic: false }), false);
  assert.equal(isPublicLoreDocument({ ...ok, isDraft: true }), false);
  assert.equal(isPublicLoreDocument({ ...ok, visible: false }), false);
  assert.equal(isPublicLoreDocument({ ...ok, deletedAt: new Date() }), false);
});

test('lore: ricompone le sezioni spezzate, toglie il testo di gioco, scarta i frammenti', () => {
  const docs = [{ _id: 'd1', title: 'Londra' }];
  const long = 'La città vive di nebbia e carbone. '.repeat(4);
  const { sections, excluded } = buildLoreSections(docs, [
    { documentId: 'd1', slug: 'citta', heading: 'La città', splitIndex: 1, order: 0, content: 'Seconda parte, ancora molto lunga per superare la soglia minima di caratteri richiesta qui.' },
    { documentId: 'd1', slug: 'citta', heading: 'La città', splitIndex: 0, order: 0, content: long },
    { documentId: 'd1', slug: 'breve', heading: 'Breve', splitIndex: 0, order: 1, content: 'Troppo corto.' },
    { documentId: 'd1', slug: 'meta', heading: 'Gioco', splitIndex: 0, order: 2, content: 'Nel gioco i giocatori scelgono la scheda. Il regolamento spiega tutto. Leggi anche la pagina.' },
    { documentId: 'altro', slug: 'x', heading: 'X', splitIndex: 0, order: 0, content: long },
  ]);
  assert.equal(sections.length, 1);
  assert.equal(excluded, 2);
  assert.ok(sections[0]!.text.startsWith('La città vive'), 'in ordine di splitIndex');
  assert.ok(sections[0]!.text.includes('Seconda parte'));
  assert.equal(sections[0]!._id, 'd1::citta');
});

test('stripGameMeta: toglie le frasi di gioco, ma «la campagna» (il contado) resta', () => {
  const clean = 'Il contado è vasto. I campi sono fertili. Il fiume è lento. Le strade sono fangose.';
  assert.equal(stripGameMeta(`${clean} Nel gioco i giocatori scelgono.`), clean, '1 frase su 5 (20%): si toglie solo quella');
  assert.equal(stripGameMeta('Il contado è vasto. Nel gioco i giocatori scelgono.'), '', '1 su 2 (50%): è materiale per giocatori, via tutto il blocco');
  assert.ok(stripGameMeta('Vive in campagna con la madre.').includes('campagna'));
  assert.equal(stripGameMeta('Il master decide. Il regolamento lo dice. Leggi anche altro.'), '');
});

test('lore: una sezione il cui TITOLO parla del gioco esce, anche se il testo non usa parole-spia', () => {
  const docs = [{ _id: 'd1', title: 'Presentazione' }];
  const body = 'La campagna principale dura circa un anno, con una trama scandita da alcuni eventi centrali che i personaggi dovranno capire. '.repeat(2);
  const { sections, excluded } = buildLoreSections(docs, [
    { documentId: 'd1', slug: 'ritmo', heading: 'Campagna e ritmo di gioco', splitIndex: 0, order: 0, content: body },
    { documentId: 'd1', slug: 'pvp', heading: 'PvE e PvP', splitIndex: 0, order: 1, content: body },
    { documentId: 'd1', slug: 'mondo', heading: 'Le strade di notte', splitIndex: 0, order: 2, content: body },
  ]);
  assert.deepEqual(sections.map((s) => s.heading), ['Le strade di notte']);
  assert.equal(excluded, 2);
});

test('stripGameMeta riconosce PvP, PG e il nome del gioco', () => {
  const clean = 'Il contado è vasto. I campi sono fertili. Il fiume è lento. Le strade sono fangose.';
  for (const meta of ['Non è previsto il PvP competitivo.', 'I PG devono collaborare.', 'In Ten Penny Novels si gioca insieme.']) {
    assert.equal(stripGameMeta(`${clean} ${meta}`), clean, meta);
  }
});
