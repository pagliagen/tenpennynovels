import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toSafeHttpUrl } from '../safeUrl';

test('http e https passano, spazi tolti', () => {
  assert.equal(toSafeHttpUrl(' https://www.parliament.uk/a?b=1 '), 'https://www.parliament.uk/a?b=1');
  assert.equal(toSafeHttpUrl('http://example.org'), 'http://example.org/');
});

test('tutto il resto è rifiutato', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.org', 'www.senza-protocollo.it', '', '   ', null, undefined]) {
    assert.equal(toSafeHttpUrl(bad), null, String(bad));
  }
});
