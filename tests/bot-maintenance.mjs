import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../public/_worker.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec("CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL); INSERT INTO app_settings VALUES('bot_maintenance_mode','1')");
const db = { prepare(sql) {
  return { first: async () => sqlite.prepare(sql).get(), bind(...args) {
    return { run: async () => sqlite.prepare(sql).run(...args) };
  } };
} };
const env = { DB: db, BOT_TOKEN: 'test-token', TELEGRAM_WEBHOOK_SECRET: 'test-secret' };
const originalFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, options) => {
  calls.push({ method: String(url).split('/').at(-1), body: JSON.parse(options.body) });
  return Response.json({ ok: true, result: true });
};
const update = (id, text) => worker.fetch(new Request('https://shop.test/webhook', {
  method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'test-secret' },
  body: JSON.stringify({ message: { from: { id }, chat: { id, type: 'private' }, text } }),
}), env);
try {
  assert.equal((await update(123, '/start')).status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'sendMessage');
  assert.match(calls[0].body.text, /технічна перерва/);
  assert.equal((await update(5905168657, '/botmaintenance off')).status, 200);
  assert.equal(sqlite.prepare("SELECT value FROM app_settings WHERE key='bot_maintenance_mode'").get().value, '0');
} finally { globalThis.fetch = originalFetch; sqlite.close(); }
