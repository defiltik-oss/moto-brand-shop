import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync('public/_worker.js', 'utf8')
  .replace('./subscriber-cache.mjs', pathToFileURL('public/subscriber-cache.mjs').href)
  .replace('./scooter-game.mjs', pathToFileURL('public/scooter-game.mjs').href)
  .replace('./product-broadcast.mjs', pathToFileURL('public/product-broadcast.mjs').href)
  + '\nexport {readProgressProfile};';
const { readProgressProfile } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE users (
  telegram_id TEXT PRIMARY KEY, username TEXT, first_name TEXT, created_at TEXT,
  rewards TEXT NOT NULL DEFAULT '[]', tokens INTEGER DEFAULT 100, jet_peak INTEGER DEFAULT 100,
  xp INTEGER DEFAULT 0, level INTEGER DEFAULT 1
);
INSERT INTO users (telegram_id,first_name,created_at) VALUES ('123','Rider','2026-11-15T12:00:00Z');
CREATE TABLE achievement_xp_grants (telegram_id TEXT, achievement_id TEXT, PRIMARY KEY(telegram_id,achievement_id));
CREATE TABLE web_achievement_events (telegram_id TEXT, event TEXT);
CREATE TABLE profile_purchases (telegram_id TEXT, item_id TEXT, kind TEXT, label TEXT);
CREATE TABLE shop_roles (id TEXT PRIMARY KEY, price INTEGER);
CREATE TABLE user_roles (telegram_id TEXT, role_id TEXT);`);
const db = { prepare(query) {
  const statement = sqlite.prepare(query);
  return {
    first: async () => statement.get(),
    bind(...values) { return {
      first: async () => statement.get(...values),
      run: async () => statement.run(...values),
      all: async () => ({ results: statement.all(...values) }),
    }; },
    run: async () => statement.run(),
  };
} };

const before = await readProgressProfile(db,'123');
assert.equal(before?.firstName,'Rider');
assert.equal(before?.rewards.includes('top-100'),false);

sqlite.exec("CREATE TABLE first_hundred_members (telegram_id TEXT PRIMARY KEY, ordinal INTEGER); INSERT INTO first_hundred_members VALUES ('123',1);");
const after = await readProgressProfile(db,'123');
assert.equal(after?.rewards.includes('top-100'),true);
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM achievement_xp_grants WHERE achievement_id='top-100'").get().n,1);
console.log('PASS: profile stays available before migration and unlocks TOP-100 afterward');
