import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../public/_worker.js';

const groupId = -1004321813879;
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE shop_orders (id INTEGER PRIMARY KEY, telegram_chat_id TEXT, telegram_message_id INTEGER, delivery_status TEXT);
  INSERT INTO shop_orders VALUES (1, '${groupId}', 41, 'sent'), (2, '${groupId}', 42, 'message_only');`);
sqlite.exec(readFileSync(new URL('../migrations/0036_order_shipment_status.sql', import.meta.url), 'utf8'));
const env = {
  BOT_TOKEN: 'test-token', TELEGRAM_WEBHOOK_SECRET: 'test-secret',
  DB: { prepare(sql) { return { bind(...args) { return { first: async () => sqlite.prepare(sql).get(...args) }; } }; } },
};
const callback = (id, user, content, chat = groupId, messageId = 40 + id, secret = env.TELEGRAM_WEBHOOK_SECRET) => worker.fetch(
  new Request('https://shop.test/webhook', {
    method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify({ callback_query: { id: 'cb', data: `order-ship:${id}`, from: {id:user},
      message: { chat: { id:chat }, message_id:messageId, ...content } } }),
  }), env);

const before = '📦 Замовлення\n\n❌ СТАТУС: НЕ ВІДПРАВЛЕНО';
const caption = { caption: before, caption_entities: [{ type: 'bold', offset: 3, length: 10 }] };
const after = '📦 Замовлення\n\n✅ СТАТУС: ВІДПРАВЛЕНО';
const events = [];
const originalFetch = globalThis.fetch;
let failEdit = false;
globalThis.fetch = async (url, init) => {
  const method = String(url).split('/').at(-1);
  const payload = JSON.parse(init.body);
  events.push({method,payload});
  if (failEdit && method.startsWith('editMessage')) return Response.json({ok:false},{status:503});
  return Response.json({ok:true,result:true});
};
const row = id => sqlite.prepare('SELECT * FROM shop_orders WHERE id=?').get(id);
try {
  assert.equal((await callback(1, 111, caption, groupId, 41, 'wrong')).status, 403);
  assert.equal(events.length, 0);
  await callback(1, 111, caption, -1001234567);
  await callback(1, 111, caption, groupId, 42);
  assert.equal(row(1).shipped_at,null);
  assert.deepEqual(events.map(event=>event.method),['answerCallbackQuery','answerCallbackQuery']);

  await callback(1, 111, caption);
  assert.equal(row(1).shipped_by,'111');
  assert.equal(row(1).delivery_status,'sent');
  const edit = events.find(event=>event.method==='editMessageCaption').payload;
  assert.equal(edit.caption,after);
  assert.equal(edit.message_id,41);
  assert.equal(edit.caption_entities[0].offset,3);
  assert.equal(edit.reply_markup.inline_keyboard[0][0].text,'✅ Відправлено');
  await callback(1, 222, {caption:after});
  assert.equal(row(1).shipped_by,'111');
  assert.equal(events.filter(event=>event.method==='editMessageCaption').length,1);

  failEdit = true;
  await callback(2, 222, {text:before});
  assert.equal(row(2).shipped_by,'222');
  assert.match(events.at(-1).payload.text,/збережено/);
  failEdit = false;
  await callback(2, 111, {text:before});
  assert.equal(row(2).shipped_by,'222');
  assert.equal(row(2).delivery_status,'message_only');
  assert.equal(events.filter(event=>event.method==='editMessageText').at(-1).payload.text,after);
} finally { globalThis.fetch = originalFetch; sqlite.close(); }
console.log('PASS: order group and webhook checks, one-way shipment, caption/text edits and retry after Telegram failure');
