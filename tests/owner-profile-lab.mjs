import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../dist-owner-preview/_worker.js';
import publicWorker from '../public/_worker.js';

const origin = 'https://preview.example.test';
const botToken = 'test-only-token';
const path = '/api/owner-preview/profile-lab';
const ownerId = 5905168657;
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE users (telegram_id TEXT PRIMARY KEY, tokens INTEGER, active_role_id TEXT);
  INSERT INTO users VALUES ('5905168657', 785, 'role-existing');
  CREATE TABLE shop_roles (id TEXT PRIMARY KEY, name TEXT, price INTEGER);
  INSERT INTO shop_roles VALUES ('role-street', 'Street Rider', 50), ('role-expensive', 'Expensive', 9999);
  CREATE TABLE user_roles (telegram_id TEXT, role_id TEXT);
  INSERT INTO user_roles VALUES ('5905168657', 'role-existing');
  INSERT INTO shop_roles VALUES ('role-existing', 'Existing role', 8000);`);

const DB = { prepare(sql) {
  const statement = sqlite.prepare(sql);
  function bound(params) {
    return {
      first: async () => statement.get(...params),
      all: async () => ({ results: statement.all(...params) }),
      run: async () => statement.run(...params),
    };
  }
  return { ...bound([]), bind: (...params) => bound(params) };
} };
const env = { BOT_TOKEN: botToken, DB, ASSETS: { fetch: async () => new Response(null, { status: 404 }) } };
const launch = id => {
  const user = JSON.stringify({ id, first_name: 'Rider' });
  const authDate = String(Math.floor(Date.now() / 1000));
  const key = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = createHmac('sha256', key).update(`auth_date=${authDate}\nuser=${user}`).digest('hex');
  return worker.fetch(new Request(origin + '/api/owner-preview/session', {
    method: 'POST', headers: { 'X-Telegram-Init-Data': new URLSearchParams({ auth_date: authDate, user, hash }).toString() },
  }), env);
};

assert.equal((await worker.fetch(new Request(origin + path), env)).status, 404);
assert.equal((await worker.fetch(new Request(origin + '/images/profile-preview/fir.webp'), env)).status, 404);
const reviewer = await launch(1584563923);
assert.equal(reviewer.status,204);
const reviewHeaders = {Cookie:reviewer.headers.get('Set-Cookie').split(';')[0]};
for (const route of [path,'/api/admin/users','/api/order']) assert.equal((await worker.fetch(new Request(origin+route,{headers:reviewHeaders}),env)).status,403);
assert.equal((await worker.fetch(new Request(origin+'/__owner-preview',{headers:reviewHeaders}),{...env,ASSETS:{fetch:()=>new Response('shop')}})).status,200);
assert.equal((await launch(7)).status, 403);
assert.equal((await publicWorker.fetch(new Request(origin + path), env)).status, 404);
assert.equal(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'owner_profile_lab'").get(), undefined);

const session = await launch(ownerId);
assert.equal(session.status, 204);
const cookie = session.headers.get('Set-Cookie').split(';')[0];
sqlite.exec(`CREATE TABLE december_entries (entry_number INTEGER, telegram_id TEXT, entered_at TEXT);
  INSERT INTO december_entries VALUES (7, '123', '2026-12-01T12:00:00.000Z'),
    (8, '456', '2026-12-31T22:00:00.000Z'),
    (9, '5905168657', '2026-12-02T12:00:00.000Z');`);
const roulette = (sessionCookie, simulate, from = origin, action = 'status', requestId) => worker.fetch(new Request(
  origin + '/api/owner-preview/december-roulette', {
    method: 'POST',
    headers: { Cookie: sessionCookie, Origin: from, 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulate, action, requestId }),
  }), { ...env, DECEMBER_GIVEAWAY: DB });
assert.equal((await roulette(reviewHeaders.Cookie, true)).status, 403);
assert.equal((await roulette(cookie, true, 'https://other.example.test')).status, 403);
if (Date.now() < Date.parse('2026-12-31T22:00:00Z')) {
  assert.equal((await roulette(cookie, false)).status, 409);
}
assert.deepEqual(await (await roulette(cookie, true)).json(), { ok: true, remaining: 3, prizes: [], awardedAttempt: null });
const spin = (id) => roulette(cookie, true, origin, 'spin', id).then(response => response.json());
const attemptId = crypto.randomUUID();
const firstSpin = await spin(attemptId);
assert.equal(firstSpin.remaining, 2);
assert.equal(firstSpin.awardedAttempt, 1);
assert.deepEqual(await spin(attemptId), firstSpin);
await Promise.all(Array.from({ length: 5 }, () => spin(crypto.randomUUID())));
const finished = await spin(crypto.randomUUID());
assert.equal(finished.remaining, 0);
assert.equal(finished.awardedAttempt, null);
assert.deepEqual(finished.prizes.map(prize => prize.attempt), [1, 2, 3]);
assert.equal(sqlite.prepare('SELECT tokens FROM users WHERE telegram_id=?').get(String(ownerId)).tokens, 785);
assert.equal((await (await roulette(cookie, true, origin, 'reset')).json()).remaining, 3);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM december_entries').get().count, 3);

const request = (body, from = origin) => worker.fetch(new Request(origin + path, {
  method: body ? 'POST' : 'GET',
  headers: { Cookie: cookie, ...(body && { Origin: from, 'Content-Type': 'application/json' }) },
  ...(body && { body: JSON.stringify(body) }),
}), env);

const initial = await request();
assert.equal(initial.headers.get('Cache-Control'), 'no-store');
const { catalog, balance, owned: initialOwned } = await initial.json();
assert.equal(balance, 1200);
assert.equal(catalog.filter(item => item.kind === 'banner').length, 19);
assert.equal(catalog.filter(item => item.kind === 'frame').length, 21);
const effects = catalog.filter(item => item.kind === 'effect');
assert.equal(effects.length, 8);
assert.ok(effects.some(item => item.id === 'garland' && item.uk === 'Вогні на хвої'));
assert.ok(effects.some(item => item.id === 'gargoyle' && item.uk === 'Нічний вартовий'));
assert.equal((await request({ action: 'buy', kind: 'effect', itemId: 'flare' })).status, 400);
assert.deepEqual(initialOwned, ['role-existing']);
assert.deepEqual(catalog.map(item => item.price), catalog.map(item => item.price).sort((a, b) => a - b));
assert.equal((await request({ action: 'equip', kind: 'banner', itemId: 'fir' })).status, 403);
assert.equal((await request({ action: 'buy', kind: 'banner', itemId: 'fir' }, 'https://other.example.test')).status, 400);
assert.equal(catalog.filter(item => item.kind === 'panel').length, 18);
const crests = catalog.filter(item => item.id.startsWith('crest-'));
assert.equal(crests.length, 20);
for (const item of crests) {
  const asset = readFileSync(new URL(`../dist-owner-preview/images/profile-preview/${item.id}.svg`, import.meta.url), 'utf8');
  assert.match(asset, /^<svg .*viewBox=/);
}
const workshop = catalog.filter(item => item.id.startsWith('workshop-'));
assert.equal(workshop.length, 10);
for (const item of workshop) {
  const asset = readFileSync(new URL(`../dist-owner-preview/images/profile-preview/${item.id}.png`, import.meta.url));
  assert.equal(asset.toString('ascii', 1, 4), 'PNG');
  assert.equal(asset[25], 6); // RGBA preserves transparencies for the avatar and profile header.
}
const purchase = { action: 'buy', kind: 'banner', itemId: 'fir' };
const attempts = await Promise.all([request(purchase), request(purchase)]);
for (const response of attempts) {
  assert.equal(response.status, 200);
  assert.equal((await response.json()).balance, 1060);
}
assert.equal((await request({ action: 'buy', kind: 'role', itemId: 'role-expensive' })).status, 409);
assert.equal((await request({ action: 'buy', kind: 'role', itemId: 'role-street' })).status, 200);
assert.equal((await request({ action: 'buy', kind: 'frame', itemId: 'evergreen' })).status, 200);
const state = await (await request()).json();
assert.equal(state.balance, 860);
assert.deepEqual(state.equipped, { banner: 'fir', role: 'role-street', frame: 'evergreen' });
assert.equal((await request({ action: 'clear', kind: 'banner' })).status, 200);
assert.equal((await (await request()).json()).equipped.banner, undefined);
assert.equal((await request({ action: 'equip', kind: 'banner', itemId: 'fir' })).status, 200);
assert.equal((await (await request()).json()).balance, 860);
assert.equal((await request({ action: 'equip', kind: 'role', itemId: 'role-existing' })).status, 200);
assert.equal((await (await request()).json()).equipped.role, 'role-existing');
assert.equal((await request({ action: 'clear', kind: 'role' })).status, 200);
assert.equal((await (await request()).json()).equipped.role, '');
assert.equal((await request({ action: 'status', status: '🎄'.repeat(121) })).status, 400);
assert.equal((await request({ action: 'status', status: '   Райдимо взимку 🎄   ' })).status, 200);
assert.equal((await request({ action: 'presence' })).status, 204);
const withStatus = await (await request()).json();
assert.equal(withStatus.status, 'Райдимо взимку 🎄');
assert.equal(withStatus.balance, 860);
assert.equal('seenAt' in withStatus.equipped, false);
assert.equal('status' in withStatus.equipped, false);
assert.ok(sqlite.prepare("SELECT json_extract(equipped, '$.seenAt') AS seen FROM owner_profile_lab").get().seen > 0);
assert.equal((await request({ action: 'status', status: '' })).status, 200);
assert.equal((await (await request()).json()).status, '');
assert.deepEqual({ ...sqlite.prepare('SELECT tokens, active_role_id FROM users').get() }, { tokens: 785, active_role_id: 'role-existing' });
const panelId = 'crest-ice-panel';
assert.equal((await request({ action: 'equip', kind: 'panel', itemId: panelId })).status, 403);
const boughtPanel = await (await request({ action: 'buy', kind: 'panel', itemId: panelId })).json();
assert.equal(boughtPanel.equipped.panel, panelId);
assert.equal(boughtPanel.balance, 835);
assert.equal((await (await request()).json()).equipped.panel, panelId);
const clearedPanel = await (await request({ action: 'clear', kind: 'panel' })).json();
assert.equal(clearedPanel.equipped.panel, undefined);
assert.ok(clearedPanel.owned.includes(panelId));
const equippedPanel = await (await request({ action: 'equip', kind: 'panel', itemId: panelId })).json();
assert.equal(equippedPanel.equipped.panel, panelId);
assert.equal(equippedPanel.balance, 835);

const liveSource = readFileSync(new URL('../public/_worker.js', import.meta.url), 'utf8')
  .replace('const PUBLIC_HOLIDAY_FEATURES = false;', 'const PUBLIC_HOLIDAY_FEATURES = true;')
  .replace(/from '(\.\/[^']+)'/g, (_, relative) => `from '${new URL(relative, new URL('../public/', import.meta.url)).href}'`);
const { default: holidayWorker } = await import(`data:text/javascript;base64,${Buffer.from(liveSource).toString('base64')}`);
sqlite.exec(`INSERT INTO users VALUES ('123', 0, NULL), ('456', 0, NULL), ('987', 0, NULL);
  CREATE TABLE jet_transactions (telegram_id TEXT, amount INTEGER, reason TEXT, created_at TEXT);
  CREATE TRIGGER role_purchase_guard BEFORE INSERT ON user_roles WHEN NEW.role_id='role-street'
    AND (SELECT tokens FROM users WHERE telegram_id=NEW.telegram_id)<50 BEGIN SELECT RAISE(ABORT,'insufficient-funds'); END;
  CREATE TRIGGER role_purchase_debit AFTER INSERT ON user_roles WHEN NEW.role_id='role-street' BEGIN
    UPDATE users SET tokens=tokens-50 WHERE telegram_id=NEW.telegram_id; END;`);
const originalNow = Date.now;
const randomDescriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(crypto), 'getRandomValues');
let roll = .5;
const liveSpin = async (telegramId, requestId = crypto.randomUUID()) => {
  const session = `${telegramId}.${Math.floor(Date.now() / 1000) + 60}`;
  const hash = createHmac('sha256', 'alexov-profile-session:' + botToken).update(session).digest('hex');
  return holidayWorker.fetch(new Request(origin + '/api/december-roulette', {
    method: 'POST', headers: { Cookie: `alexov_profile_session=${session}.${hash}`, Origin: origin },
    body: JSON.stringify({ action: 'spin', requestId, simulate: true }),
  }), env);
};
try {
  Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: array => { array[0] = roll * 2 ** 32; return array; } });
  Date.now = () => Date.parse('2026-12-31T21:59:59Z');
  assert.equal((await liveSpin('123')).status, 409);
  Date.now = () => Date.parse('2026-12-31T22:00:00Z');
  const id = crypto.randomUUID();
  assert.equal((await (await liveSpin('123', id)).json()).prizes[0].id, 'jet');
  assert.equal((await (await liveSpin('123', id)).json()).remaining, 2);
  assert.equal(sqlite.prepare("SELECT tokens FROM users WHERE telegram_id='123'").get().tokens, 50);
  roll = .08;
  assert.equal((await (await liveSpin('123')).json()).prizes[1].id, 'role');
  assert.equal(sqlite.prepare("SELECT tokens FROM users WHERE telegram_id='123'").get().tokens, 50);
  assert.equal(sqlite.prepare("SELECT role_id FROM user_roles WHERE telegram_id='123'").get().role_id, 'role-street');
  roll = .2;
  assert.equal((await (await liveSpin('123')).json()).prizes[2].id, 'cosmetic');
  assert.equal(sqlite.prepare("SELECT json_extract(owned, '$.snowline') AS prize FROM owner_profile_lab WHERE telegram_id='123'").get().prize, 1);
  roll = .001;
  assert.equal((await (await liveSpin('456')).json()).prizes[0].id, 'keychain');
  assert.equal((await (await liveSpin('987')).json()).prizes[0].id, 'jet');
} finally {
  Date.now = originalNow;
  delete crypto.getRandomValues;
  assert.equal(crypto.getRandomValues, randomDescriptor.value);
}

console.log('PASS: preview access, profile purchases, Kyiv midnight, three idempotent spins and all four prize types');
