import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { queueProductBroadcast, runProductBroadcasts, handleProductCallback } from '../public/product-broadcast.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE users(telegram_id TEXT PRIMARY KEY);
  CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
  CREATE TABLE products(id TEXT PRIMARY KEY,details TEXT NOT NULL,hidden INTEGER DEFAULT 0);
  CREATE TABLE product_variants(product_id TEXT,id TEXT,position INTEGER,details TEXT);
  INSERT INTO users VALUES('1234'),('5678');
  INSERT INTO products VALUES('shield','{"statusType":"in_stock","price":300,"titleUk":"Щиток"}',0);
  INSERT INTO product_variants VALUES('shield','white',0,'{}');`);
sqlite.exec(readFileSync('migrations/0019_product_broadcasts.sql', 'utf8'));
const db = {
  prepare(sql) { return { run: async () => sqlite.prepare(sql).run(), first: async () => sqlite.prepare(sql).get(), bind(...values) { const stmt = sqlite.prepare(sql); return {
    first: async () => stmt.get(...values), all: async () => ({ results: stmt.all(...values) }),
    run: async () => stmt.run(...values),
  }; } }; },
};
const product = { id:'shield',titleUk:'Щиток',descriptionUk:'Для самоката',image:'/shield.png',price:300,
  colorVariants:[{id:'white',nameUk:'Білий'}] };
const job = await queueProductBroadcast(db,product,'new');
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM product_broadcast_recipients').get().n,2);
const originalFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  const method = String(url).split('/').at(-1);
  calls.push({method,body});
  if (method === 'sendPhoto' && body.chat_id === '5678')
    return Response.json({ok:false,error_code:400}, {status:400});
  return Response.json({ok:true,result:{}});
};
try {
  const env={DB:db,BOT_TOKEN:'test',WEBAPP_URL:'https://example.org'};
  await runProductBroadcasts(env);
  await runProductBroadcasts(env);
  assert.equal(calls.filter(c=>c.method==='sendPhoto').length,2);
  assert.equal(calls.find(c=>c.method==='sendPhoto').body.reply_markup.inline_keyboard[0][0].web_app.url,'https://example.org/?start_param=product_shield');
  assert.equal(calls.find(c=>c.method==='sendPhoto').body.reply_markup.inline_keyboard.length,1);
  assert.equal(calls.filter(c=>c.method==='sendMessage' && c.body.chat_id==='5678').length,1);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM product_broadcast_recipients WHERE state='sent'").get().n,2);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM product_broadcasts WHERE finished_at IS NOT NULL').get().n,1);
  const pausedJob = await queueProductBroadcast(db, product, 'restock');
  sqlite.prepare("INSERT INTO app_settings(key,value) VALUES('bot_maintenance_mode','1')").run();
  const beforePause = calls.length;
  await runProductBroadcasts(env);
  assert.equal(calls.length, beforePause);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM product_broadcast_recipients WHERE broadcast_id=? AND state='pending'").get(pausedJob).n,2);
  sqlite.prepare("UPDATE app_settings SET value='0' WHERE key='bot_maintenance_mode'").run();
  await runProductBroadcasts(env);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM product_broadcast_recipients WHERE broadcast_id=? AND state='sent'").get(pausedJob).n,2);
  const callback = (action) => ({callback_query:{id:'cb',data:action,from:{id:1234},message:{chat:{id:1234,type:'private'}}}});
  assert.equal(await handleProductCallback(callback(`bp:${job}`),env),true);
  assert.match(calls.at(-1).body.reply_markup.inline_keyboard[0][0].url,/startapp=order_shield/);
  await handleProductCallback(callback(`bv:${job}:0`),env);
  await handleProductCallback(callback(`bc:${job}:0`),env);
  await handleProductCallback(callback(`bc:${job}:0`),env);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM bot_product_orders').get().n,0);
  assert.equal(calls.some(c=>c.body.chat_id==='5905168657'),false);
} finally { globalThis.fetch=originalFetch; sqlite.close(); }
console.log('PASS: queue, send once, all order callbacks open Mini App without creating incomplete bot orders');
