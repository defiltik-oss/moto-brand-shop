import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { retryFailedShopOrders } from '../public/order-retry.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE shop_orders(
  id INTEGER PRIMARY KEY, customer_id INTEGER, telegram_id TEXT, order_details TEXT,
  receipt_data BLOB, receipt_metadata TEXT, delivery_status TEXT,
  delivery_attempts INTEGER DEFAULT 0, delivery_retry_at INTEGER DEFAULT 0,
  telegram_message_id INTEGER, telegram_chat_id TEXT, telegram_file_id TEXT
);`);
sqlite.prepare(`INSERT INTO shop_orders(id,customer_id,telegram_id,order_details,receipt_data,receipt_metadata,delivery_status)
  VALUES(?,?,?,?,?,?,?)`).run(5,1,'1234',JSON.stringify({ productTitle:'Брелок',fullName:'Іван Тестовий',
  phone:'123456789',npBranch:'Вінниця',qty:'1',totalAmount:'70' }),
  new Uint8Array([1,2,3]),JSON.stringify({name:'check.png',type:'image/png'}),'failed');
sqlite.prepare(`INSERT INTO shop_orders(id,customer_id,telegram_id,order_details,receipt_data,receipt_metadata,delivery_status)
  VALUES(?,?,?,?,?,?,?)`).run(6,2,'5678',JSON.stringify({ productTitle:'Брелок',fullName:'Іван Тестовий',
  phone:'123456789',npBranch:'Вінниця',qty:'1',totalAmount:'70' }),
  new Uint8Array([1,2,3]),JSON.stringify({name:'check.png',type:'image/png'}),'message_only');
sqlite.exec("UPDATE shop_orders SET telegram_message_id=41,telegram_chat_id='-1004321813879' WHERE id=6");
const DB = { prepare(sql) { return { bind(...values) { const statement = sqlite.prepare(sql);
  return { all: async () => ({ results: statement.all(...values) }),
    first: async () => statement.get(...values), run: async () => statement.run(...values) };
} }; } };
const originalFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (_url, {body}) => {
  calls.push(body);
  assert.equal(body.get('chat_id'), '-1004321813879');
  assert.match(body.get('caption'), /Іван Тестовий/);
  assert.equal(body.get('photo').size, 3);
  return Response.json({ok:true,result:{message_id:42,chat:{id:-1004321813879},photo:[{file_id:'photo1'}]}});
};
try {
  await retryFailedShopOrders({DB,BOT_TOKEN:'test'});
  await retryFailedShopOrders({DB,BOT_TOKEN:'test'});
  assert.equal(calls.length,2);
  assert.match(calls[0].get('caption'), /СТАТУС: НЕ ВІДПРАВЛЕНО/);
  assert.equal(JSON.parse(calls[0].get('reply_markup')).inline_keyboard[0][0].callback_data,'order-ship:5');
  assert.equal(JSON.parse(calls[1].get('reply_parameters')).message_id,41);
  assert.equal(calls[1].has('reply_markup'),false);
  for (const row of sqlite.prepare('SELECT id,delivery_status,telegram_chat_id,telegram_file_id,telegram_message_id FROM shop_orders').all()) {
    assert.equal(row.delivery_status,'sent');
    assert.equal(row.telegram_chat_id,'-1004321813879');
    assert.equal(row.telegram_file_id,'photo1');
    assert.equal(row.telegram_message_id,row.id === 5 ? 42 : 41);
  }
} finally { globalThis.fetch=originalFetch; sqlite.close(); }
console.log('PASS: failed paid order sends full customer details and saved receipt to manager group once');
