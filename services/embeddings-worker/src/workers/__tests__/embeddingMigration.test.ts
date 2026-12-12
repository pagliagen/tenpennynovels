import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chatText, forumPostText, planMigration } from '../embeddingMigration';

const wanted = { model: 'intfloat/multilingual-e5-small', layout: 1 };

test('nessuno stato salvato: migrazione completa', () => {
  assert.equal(planMigration(null, wanted), 'full');
});

test('stesso modello e layout: niente da fare', () => {
  assert.equal(planMigration({ ...wanted }, wanted), 'none');
});

test('modello diverso o layout diverso: migrazione completa', () => {
  assert.equal(planMigration({ model: 'paraphrase-multilingual-MiniLM-L12-v2', layout: 1 }, wanted), 'full');
  assert.equal(planMigration({ model: wanted.model, layout: 0 }, wanted), 'full');
  assert.equal(planMigration({ model: wanted.model }, wanted), 'full');
});

test('i testi ricalcolati sono quelli che il worker usa alla creazione', () => {
  assert.equal(forumPostText({ authorCharacterName: 'Ada', topicSlug: 'taverna', discussionSlug: 'benvenuti', content: 'Ciao' }), 'Ada in taverna/benvenuti: Ciao');
  assert.equal(chatText({ characterName: 'Tibbi', locationName: 'Ten Bells', content: 'Salve' }), 'Tibbi a Ten Bells: Salve');
});
