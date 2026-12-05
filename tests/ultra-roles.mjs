import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const sqlite = new DatabaseSync(':memory:');
try {
  sqlite.exec(`CREATE TABLE shop_roles(id TEXT PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL,description TEXT NOT NULL,
      icon TEXT,badge_start TEXT,badge_mid TEXT,badge_end TEXT,rarity TEXT);
    CREATE TABLE user_roles(telegram_id TEXT NOT NULL,role_id TEXT NOT NULL);
    CREATE TABLE users(telegram_id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, username TEXT,
      active_role_id TEXT, tokens INTEGER, rewards TEXT, created_at TEXT);
    INSERT INTO shop_roles(id,name,price,description) VALUES ('role-legend','LEGEND',2500,'Existing role');
    INSERT INTO users VALUES ('123','Олена','Коваль','private_handle','role-god-1m',250000,'["top-100"]','2026-11-01T00:00:00Z');`);
  sqlite.exec(readFileSync('migrations/0018_ultra_premium_roles.sql','utf8'));
  const roles = sqlite.prepare('SELECT id,name,price,rarity FROM shop_roles ORDER BY price,id').all();
  assert.equal(roles[0].name,'LEGEND','the existing role must remain unchanged');
  assert.deepEqual(roles.slice(1).map(({name,price})=>[name,price]),[
    ['Legend',100000],['Overlord',250000],['Immortal',500000],['God',1000000],
  ]);
  assert.deepEqual(sqlite.prepare('SELECT name FROM shop_roles WHERE price >= 100000 ORDER BY price DESC').all().map(row=>row.name),
    ['God','Immortal','Overlord','Legend']);
  for (const role of roles.slice(1)) {
    assert.match(role.name,/^[A-Za-z]+$/,'premium role names must be single English words');
    sqlite.prepare('INSERT INTO user_roles VALUES (?,?)').run('123',role.id);
  }
  const source = readFileSync('public/_worker.js','utf8')
    .replace('./subscriber-cache.mjs',pathToFileURL('public/subscriber-cache.mjs').href)
.replace('./scooter-game.mjs',pathToFileURL('public/scooter-game.mjs').href)
.replace('./product-broadcast.mjs',pathToFileURL('public/product-broadcast.mjs').href)
    + '\nexport {PUBLIC_ROLES_SQL,toPublicLeaderboardEntry};';
  const {PUBLIC_ROLES_SQL,toPublicLeaderboardEntry} = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const row = sqlite.prepare(`SELECT *,${PUBLIC_ROLES_SQL},
    CAST(MAX(0,julianday('now')-julianday(created_at)) AS INTEGER) AS days_in_project FROM users`).get();
  const card = toPublicLeaderboardEntry(row,0);
  assert.deepEqual(card.ownedRoles.map(role=>role.name),['Legend','Overlord','Immortal','God']);
  assert.equal(card.activeRole?.name,'God');
  assert.equal(card.rewards.includes('top-100'),true);
  assert.ok(card.daysInProject>=0);
  assert.doesNotMatch(JSON.stringify(card),/private_handle|"telegram_id"|"username"|"id":"123"|tg:\/\/user/);
  console.log('PASS: migration prices, sorted roles, active God and private public card');
} finally { sqlite.close(); }
