import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRequest } from '../http/guard';

const ok = { method: 'GET', host: '127.0.0.1:8790', origin: undefined, contentType: undefined, port: 8790 };

test('Host: solo nomi locali con la nostra porta (DNS rebinding)', () => {
  assert.equal(checkRequest(ok).ok, true);
  assert.equal(checkRequest({ ...ok, host: 'localhost:8790' }).ok, true);
  assert.equal(checkRequest({ ...ok, host: '[::1]:8790' }).ok, true);
  for (const host of ['evil.example.com:8790', '127.0.0.1.evil.com:8790', '127.0.0.1:9999', '127.0.0.1', undefined]) {
    assert.equal(checkRequest({ ...ok, host }).ok, false, String(host));
  }
});

test('scrittura: Origin diverso o assente-con-form = rifiutato; stesso sito con JSON = ok', () => {
  const post = { ...ok, method: 'POST', contentType: 'application/json' };
  assert.equal(checkRequest(post).ok, true, 'senza Origin (curl, test)');
  assert.equal(checkRequest({ ...post, origin: 'http://127.0.0.1:8790' }).ok, true);
  assert.deepEqual(checkRequest({ ...post, origin: 'https://evil.example.com' }), { ok: false, status: 403, message: 'Origine non ammessa' });
  assert.deepEqual(checkRequest({ ...post, origin: 'null' }), { ok: false, status: 403, message: 'Origine non ammessa' });
  assert.deepEqual(checkRequest({ ...post, contentType: 'text/plain' }), { ok: false, status: 415, message: 'Serve application/json' });
  assert.equal(checkRequest({ ...post, contentType: 'application/x-www-form-urlencoded' }).ok, false);
});
