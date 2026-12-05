import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync('public/_worker.js', 'utf8').replace('./subscriber-cache.mjs', pathToFileURL('public/subscriber-cache.mjs').href)
  .replace('./scooter-game.mjs', pathToFileURL('public/scooter-game.mjs').href)
  .replace('./product-broadcast.mjs', pathToFileURL('public/product-broadcast.mjs').href)
  + '\nexport {createProfileSession};';
const { default: worker, createProfileSession } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE products(id TEXT PRIMARY KEY, details TEXT, hidden INTEGER DEFAULT 0);
  CREATE TABLE catalog_photos(id TEXT PRIMARY KEY, product_id TEXT REFERENCES products(id), mime TEXT, content BLOB);
  CREATE TABLE product_variants(product_id TEXT REFERENCES products(id), id TEXT, details TEXT, position INTEGER DEFAULT 0);
  INSERT INTO products VALUES('example','{}',0);
  INSERT INTO catalog_photos VALUES('photo','example','image/png',X'00');
  INSERT INTO product_variants(product_id,id,details) VALUES('example','red','{}');`);
const db = {
  prepare(query) { const stmt=sqlite.prepare(query); return {all:async()=>({results:stmt.all()}),bind(...values) {return {first:async()=>stmt.get(...values),run:async()=>stmt.run(...values)};}};},
  batch: async statements => { for(const statement of statements) await statement.run(); },
};
const token='catalog-test-secret';
const ownerCookie=(await createProfileSession('5905168657',token)).split(';')[0];
const managerCookie=(await createProfileSession('1584563923',token)).split(';')[0];
const otherCookie=(await createProfileSession('1234',token)).split(';')[0];
const remove=(cookie,body,origin='https://shop.test')=>worker.fetch(new Request('https://shop.test/api/admin/products',{
  method:'DELETE', headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'}, body:JSON.stringify(body),
}),{ BOT_TOKEN:token,DB:db });
assert.equal((await remove(otherCookie,{id:'example',confirmId:'example'})).status,403);
assert.equal((await remove(ownerCookie,{id:'example',confirmId:'example'},'https://other.test')).status,403);
assert.equal((await remove(ownerCookie,{id:'example',confirmId:'wrong'})).status,400);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM products').get().n,1);
assert.equal((await remove(ownerCookie,{id:'example',confirmId:'example'})).status,200);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM products').get().n,0);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM product_variants').get().n,0);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM catalog_photos').get().n,0);
sqlite.prepare("INSERT INTO products VALUES('second','{}',0)").run();
assert.equal((await remove(managerCookie,{id:'second',confirmId:'second'})).status,200);
for (const id of ['scooter-shield-vst','zip-hoodie','stickerpack','older','newer','newest'])
  sqlite.prepare('INSERT INTO products VALUES(?,?,0)').run(id,JSON.stringify({id}));
const catalog = await worker.fetch(new Request('https://shop.test/api/catalog'), {DB:db});
assert.equal(catalog.status, 200);
assert.deepEqual((await catalog.json()).products.map(item => item.id),
  ['newest','newer','older','scooter-shield-vst','zip-hoodie','stickerpack']);
console.log('PASS: deletion requires owner, same origin, matching confirmation and cleans attachments');
