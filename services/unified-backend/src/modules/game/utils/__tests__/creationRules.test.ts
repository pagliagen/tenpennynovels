import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageProblem, languageProblem, lockedSkillProblem } from '../creationRules';

test('minorenni rifiutati anche se la configurazione dice 16', () => {
  assert.match(ageProblem('Età', 17, { min: 16, max: 80 })!, /tra 18 e 80/);
  assert.equal(ageProblem('Età', 18, { min: 16, max: 80 }), null);
  assert.ok(ageProblem('Età', 20, { min: 21, max: 80 }));
  assert.ok(ageProblem('Età', undefined, { min: 18, max: 80 }));
});

test('le abilità del master non si comprano', () => {
  assert.ok(lockedSkillProblem({ name: 'Occultismo', lockedForPlayer: true }, 5));
  assert.equal(lockedSkillProblem({ name: 'Occultismo', lockedForPlayer: true }, 0), null);
  assert.equal(lockedSkillProblem({ name: 'Storia' }, 5), null);
});

test('al massimo tre lingue straniere; le altre specializzazioni non contano', () => {
  const catalog = [{ name: 'Lingua straniera', placeholderType: 'lingua' }, { name: 'Altro', placeholderType: 'arte' }];
  const lang = { basedOnTemplate: 'Lingua straniera' };
  assert.equal(languageProblem(catalog, [lang, lang, lang, { basedOnTemplate: 'Altro' }]), null);
  assert.ok(languageProblem(catalog, [lang, lang, lang, lang]));
});
