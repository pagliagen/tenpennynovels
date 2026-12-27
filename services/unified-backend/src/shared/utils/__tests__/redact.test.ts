import assert from 'node:assert/strict';
import { test } from 'node:test';

import { redact } from '../redact';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.abc-DEF_123';

test('oscura token e sessionId nelle URL, lasciando il resto', () => {
  assert.equal(
    redact('GET /documents/preview/abc?token=xyz123&lang=it HTTP/1.1'),
    'GET /documents/preview/abc?token=***&lang=it HTTP/1.1',
  );
  assert.equal(redact('"/socket.io/?EIO=4&sessionId=1b2c-3d" 101'), '"/socket.io/?EIO=4&sessionId=***" 101');
});

test('oscura un JWT ovunque, anche annidato, senza modificare l’originale', () => {
  const meta = { headers: [`Bearer ${JWT}`], n: 1 };
  assert.deepEqual(redact(meta), { headers: ['Bearer ***'], n: 1 });
  assert.equal(meta.headers[0], `Bearer ${JWT}`);
});
