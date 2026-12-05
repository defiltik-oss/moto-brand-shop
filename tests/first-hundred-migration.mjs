import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const migration = readFileSync('migrations/0016_first_hundred_and_elite_roles.sql', 'utf8');
function createDatabase(count) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users(telegram_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE achievement_xp_grants(telegram_id TEXT NOT NULL, achievement_id TEXT NOT NULL, PRIMARY KEY(telegram_id,achievement_id));
    CREATE TRIGGER achievement_xp_credit AFTER INSERT ON achievement_xp_grants BEGIN
      UPDATE users SET xp=xp+100 WHERE telegram_id=NEW.telegram_id;
    END;
    CREATE TABLE shop_roles(id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, description TEXT NOT NULL,
      icon TEXT, badge_start TEXT, badge_mid TEXT, badge_end TEXT, rarity TEXT);`);
  const insert = db.prepare('INSERT INTO users(telegram_id,created_at) VALUES (?,?)');
  for (let i = count; i > 0; i--) insert.run(`user-${i}`, new Date(Date.UTC(2026, 0, i)).toISOString());
  db.exec(migration);
  return db;
}

const existing = createDatabase(101);
assert.equal(existing.prepare('SELECT count(*) AS n FROM first_hundred_members').get().n, 100);
assert.equal(existing.prepare("SELECT ordinal FROM first_hundred_members WHERE telegram_id='user-1'").get().ordinal, 1);
assert.equal(existing.prepare("SELECT 1 FROM first_hundred_members WHERE telegram_id='user-101'").get(), undefined);
assert.equal(existing.prepare("SELECT xp FROM users WHERE telegram_id='user-1'").get().xp, 100);
existing.prepare('INSERT INTO users(telegram_id,created_at) VALUES (?,?)').run('user-102', new Date().toISOString());
assert.equal(existing.prepare("SELECT 1 FROM first_hundred_members WHERE telegram_id='user-102'").get(), undefined);
assert.deepEqual(existing.prepare('SELECT price FROM shop_roles WHERE id LIKE ? ORDER BY price').all('role-%').map(r=>r.price), [5000, 10000, 25000, 50000, 100000]);

const openSlot = createDatabase(99);
openSlot.prepare('INSERT INTO users(telegram_id,created_at) VALUES (?,?)').run('new-100', new Date().toISOString());
assert.equal(openSlot.prepare("SELECT ordinal FROM first_hundred_members WHERE telegram_id='new-100'").get().ordinal, 100);
assert.equal(openSlot.prepare("SELECT xp FROM users WHERE telegram_id='new-100'").get().xp, 100);
openSlot.prepare('INSERT INTO users(telegram_id,created_at) VALUES (?,?)').run('new-101', new Date().toISOString());
assert.equal(openSlot.prepare("SELECT 1 FROM first_hundred_members WHERE telegram_id='new-101'").get(), undefined);
console.log('PASS: first 100 backfill, stable rank, new signups, XP once, elite prices');
