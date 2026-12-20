import { test } from 'node:test';
import assert from 'node:assert/strict';
import { managedElsewhere, EXCLUDE_MANAGED_ELSEWHERE } from '../systemConfigRules';

test('le categorie ticket si gestiscono dalla loro pagina', () => {
  assert.match(managedElsewhere('ticket_category_game_bug_report')?.where ?? '', /dalla pagina .Categorie ticket/);
});
test('le altre configurazioni restano modificabili', () => {
  assert.equal(managedElsewhere('character_stat_total_points'), null);
  assert.equal(managedElsewhere('ticket_enabled'), null);
});
test('il filtro dell\'elenco esclude solo quelle', () => {
  const re = EXCLUDE_MANAGED_ELSEWHERE.configKey.$not;
  assert.equal(re.test('ticket_category_x'), true);
  assert.equal(re.test('economy_rent'), false);
});
