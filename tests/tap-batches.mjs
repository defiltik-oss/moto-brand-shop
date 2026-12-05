import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync('public/_worker.js', 'utf8').replace('./subscriber-cache.mjs', pathToFileURL('public/subscriber-cache.mjs').href)
  .replace('./scooter-game.mjs', pathToFileURL('public/scooter-game.mjs').href)
  .replace('./product-broadcast.mjs', pathToFileURL('public/product-broadcast.mjs').href)
  + '\nexport {handleJetActivity,createProfileSession};';
const { handleJetActivity, createProfileSession } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE users (
  telegram_id TEXT PRIMARY KEY, tokens INTEGER DEFAULT 100,
  jet_hourly_at INTEGER DEFAULT 0, activity_rewarded_at TEXT,
  jet_tap_units INTEGER DEFAULT 0, jet_tap_exchanged INTEGER DEFAULT 0,
  jet_tap_last_ms INTEGER DEFAULT 0, jet_tap_day INTEGER DEFAULT 0, jet_tap_day_count INTEGER DEFAULT 0
); INSERT INTO users(telegram_id) VALUES('123');`);
const db = { prepare(query) {
  const statement = sqlite.prepare(query);
  return { bind(...params) { return { first: async () => statement.get(...params) }; } };
} };
const token = 'tap-test-secret';
const cookie = (await createProfileSession('123', token)).split(';')[0];
const env = { DB: db };
const send = (count, authorized = true, path = 'tap') => handleJetActivity(new Request(`https://shop.test/api/jet/${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorized ? { Cookie: cookie } : {}) },
  body: JSON.stringify({ count }),
}), env, token);

assert.equal((await send(5, false)).status, 401);
assert.equal((await send(6)).status, 400);
assert.equal((await send(5)).status, 200);
assert.equal(sqlite.prepare('SELECT jet_tap_units AS units FROM users').get().units, 50);
assert.equal((await send(5)).status, 429);
sqlite.prepare('UPDATE users SET jet_tap_last_ms=?, jet_tap_day_count=1198, jet_tap_day=?')
  .run(Date.now()-1500, Math.floor(Date.now()/86400000));
assert.equal((await send(5)).status, 200);
assert.equal(sqlite.prepare('SELECT jet_tap_units AS units, jet_tap_day_count AS count FROM users').get().units, 70);
assert.equal(sqlite.prepare('SELECT jet_tap_day_count AS count FROM users').get().count, 1200);
assert.equal((await send(1)).status, 429);
console.log('PASS: batched tap, throttling, daily cap and unauthorized request');
