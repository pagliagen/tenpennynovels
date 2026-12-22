import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinSentences, splitSentences } from '../psyche/verify';

test('le frasi si separano tra parlato e azioni, e si ricompongono negli stessi blocchi', () => {
  const content = '*Versa il gin.* Buonasera. Come si chiama? *Annuisce piano.*';
  const sentences = splitSentences(content);
  assert.deepEqual(sentences.map((s) => [s.action, s.text]), [[true, 'Versa il gin.'], [false, 'Buonasera.'], [false, 'Come si chiama?'], [true, 'Annuisce piano.']]);
  assert.equal(joinSentences(sentences), content);
  assert.equal(joinSentences(sentences.filter((_, i) => i !== 1)), '*Versa il gin.* Come si chiama? *Annuisce piano.*');
});
