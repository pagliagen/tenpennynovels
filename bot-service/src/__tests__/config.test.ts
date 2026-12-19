import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertLocalMongoUri, isLocalHost, loadConfig, mongoHosts } from '../config';

const base = { MONGODB_URI: 'mongodb://u:p@localhost:27017/botservice?authSource=admin' };

test('host di un URI Mongo: anche più host, password con simboli, IPv6', () => {
  assert.deepEqual(mongoHosts('mongodb://u:p%40ss@a:1,b:2/db'), ['a', 'b']);
  assert.deepEqual(mongoHosts('mongodb://localhost/db'), ['localhost']);
  assert.deepEqual(mongoHosts('mongodb://[::1]:27017/db'), ['[::1]']);
});

test('solo Mongo locale: un host remoto, srv o misto è rifiutato', () => {
  assert.doesNotThrow(() => assertLocalMongoUri('mongodb://u:p@127.0.0.1:27017/x', 'U'));
  assert.throws(() => assertLocalMongoUri('mongodb://u:p@db.example.com:27017/x', 'U'), /solo Mongo locale/);
  assert.throws(() => assertLocalMongoUri('mongodb+srv://u:p@localhost/x', 'U'), /solo Mongo locale/);
  assert.throws(() => assertLocalMongoUri('mongodb://localhost:1,evil.example.com:2/x', 'U'), /solo Mongo locale/);
  assert.throws(() => assertLocalMongoUri('mongodb://localhost.evil.com/x', 'U'), /solo Mongo locale/, 'un dominio che inizia con localhost non è locale');
  assert.throws(() => assertLocalMongoUri('non-un-uri', 'U'), /solo Mongo locale/);
});

test('il sito ascolta solo su loopback', () => {
  assert.equal(isLocalHost('127.0.0.1'), true);
  assert.equal(isLocalHost('0.0.0.0'), false);
  assert.throws(() => loadConfig({ ...base, HOST: '0.0.0.0' }), /loopback/);
  assert.equal(loadConfig(base).port, 8790);
});

test('la sorgente è facoltativa e, se c\'è, deve essere locale', () => {
  assert.equal(loadConfig(base).sourceUri, null);
  assert.equal(loadConfig({ ...base, SOURCE_MONGODB_URI: '  ' }).sourceUri, null);
  assert.throws(() => loadConfig({ ...base, SOURCE_MONGODB_URI: 'mongodb://u:p@51.83.47.109:27017/x' }), /SOURCE_MONGODB_URI/);
});
