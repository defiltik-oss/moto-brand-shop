import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE products(id TEXT PRIMARY KEY,details TEXT,hidden INTEGER);
  CREATE TABLE product_variants(product_id TEXT,id TEXT,position INTEGER,details TEXT,
    PRIMARY KEY(product_id,id));
  INSERT INTO products VALUES('alexov-gta-keychain','{"price":70,"statusType":"in_stock"}',0);`);
const migration = readFileSync('migrations/0022_gta_keychain_colors.sql','utf8');
db.exec(migration);
db.exec(migration);
const photosAndPrice = readFileSync('migrations/0024_keychain_photos_and_price.sql','utf8');
db.exec(photosAndPrice);
db.exec(photosAndPrice);
const priceMigration = readFileSync('migrations/0025_keychain_price_100.sql','utf8');
db.exec(priceMigration);
db.exec(priceMigration);
const variants = db.prepare(`SELECT id,json_extract(details,'$.nameUk') AS name,
  json_extract(details,'$.image') AS image,
  json_extract(details,'$.photos') AS photos FROM product_variants ORDER BY position`).all();
assert.deepEqual(variants.map(v=>v.id), ['black','white']);
assert.deepEqual(variants.map(v=>v.name), ['Чорний','Білий']);
for (const variant of variants) {
  assert.equal(variant.image, `/images/products/gta-keychain-${variant.id}-cutout.png`);
  assert.equal(existsSync('public'+variant.image), true);
  assert.deepEqual(JSON.parse(variant.photos), [variant.image]);
}
const product = JSON.parse(db.prepare('SELECT details FROM products').get().details);
assert.equal(product.price,100);
assert.equal(product.priceUah,'100');
assert.equal(product.image,variants[0].image);
assert.deepEqual(product.gallery,variants.map(v=>v.image));
db.close();
console.log('PASS: two keychain colors, updated photos and price, safe repeat');
