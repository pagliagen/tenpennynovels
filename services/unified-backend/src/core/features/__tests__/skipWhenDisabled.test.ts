import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import express, { Router } from 'express';
import { skipWhenDisabled } from '../middleware/skipWhenDisabled';

test('una feature spenta non oscura quelle montate dopo sullo stesso prefisso', async () => {
  const off = Router().get('/off', (_req, res) => void res.send('off'));
  const on = Router().get('/on', (_req, res) => void res.send('on'));
  const app = express();
  app.use('/game/', skipWhenDisabled(async () => false, off));
  app.use('/game/', skipWhenDisabled(async () => true, on));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/game`;
  try {
    assert.equal((await fetch(`${base}/on`)).status, 200);
    assert.equal((await fetch(`${base}/off`)).status, 404);
  } finally {
    server.close();
  }
});
