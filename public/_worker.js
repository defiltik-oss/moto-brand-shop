import { readManualSubscribers, saveManualSubscribers } from './subscriber-cache.mjs';
import { handleScooterGame, ALLOWED_GAME_CHATS, ALLOW_ALL_CHATS } from './scooter-game.mjs';
import { queueProductBroadcast, handleProductCallback } from './product-broadcast.mjs';
/**
 * Cloudflare Pages Worker (_worker.js) для Alexov Shop (Telegram Mini App)
 *
 * Повноцінна хмарна база даних Cloudflare D1 (таблиця `users`):
 * - telegram_id (TEXT PRIMARY KEY)
 * - username (TEXT)
 * - first_name (TEXT)
 * - last_name (TEXT)
 * - photo_url (TEXT)
 * - tokens (INTEGER, стартовий баланс 100 JET — зберігається виключно на сервері)
 * - roles (TEXT — ролі та теги в стилі Discord)
 * - tags (TEXT — синхронне поле ролей/тегів)
 * - xp (INTEGER)
 * - level (INTEGER)
 * - rewards (TEXT — JSON-масив ID виданих ачівок)
 * - created_at (TEXT — точна дата і час першого входу / реєстрації)
 * - last_login_at (TEXT — час останнього входу)
 *
 * Серверний контроль і безпека:
 * - Усі зміни балансу (tokens), ролей (roles/tags), рівня (level/xp) та ачівок (rewards)
 *   відбуваються суворо на боці бекенду (Cloudflare Worker + D1), виключаючи будь-які
 *   маніпуляції через клієнтський код або консоль браузера.
 * - Адміністратор (ID: 5905168657) керує даними користувачів через захищені серверні
 *   команди Telegram-бота (/users, /user, /setjet, /addjet, /setrole, /setlvl, /give, /maintenance)
 *   або захищені серверні запити /api/admin/* із криптографічною перевіркою.
 */

const ADMIN_TELEGRAM_ID = '5905168657';
const OWNER_PREVIEW = false;
const PUBLIC_HOLIDAY_FEATURES = false;
const platePrinter = null;
const PREMIUM_PLATE = null;
const OWNER_PREVIEW_PRODUCT = null;
// Astro embeds the private WebP in the Pages Worker during the build.
const OWNER_MASCOT_WEBP = '';
const CATALOG_MANAGER_TELEGRAM_ID = '1584563923';
const ORDERS_GROUP_ID = '-1004321813879';

const TENURE_REWARDS = [
  ['tenure-1d', 1], ['tenure-7d', 7], ['tenure-14d', 14], ['tenure-1m', 30],
  ['tenure-3m', 90], ['tenure-6m', 180], ['tenure-1y', 365],
];
const JET_REWARDS = [
  ['jet-rookie', 100], ['jet-saver', 150], ['jet-magnate', 500], ['jet-whale-1000', 1000],
];

TENURE_REWARDS.push(...[["tenure-extra-2",2],["tenure-extra-3",3],["tenure-extra-5",5],["tenure-extra-10",10],["tenure-extra-21",21],["tenure-extra-45",45],["tenure-extra-60",60],["tenure-extra-120",120],["tenure-extra-150",150],["tenure-extra-210",210],["tenure-extra-240",240],["tenure-extra-270",270],["tenure-extra-300",300],["tenure-extra-400",400],["tenure-extra-500",500],["tenure-extra-600",600],["tenure-extra-730",730]]);
JET_REWARDS.push(...[["jet-extra-200",200],["jet-extra-250",250],["jet-extra-300",300],["jet-extra-400",400],["jet-extra-600",600],["jet-extra-750",750],["jet-extra-900",900],["jet-extra-1250",1250],["jet-extra-1500",1500],["jet-extra-2000",2000],["jet-extra-2500",2500],["jet-extra-3000",3000],["jet-extra-4000",4000],["jet-extra-5000",5000],["jet-extra-7500",7500],["jet-extra-10000",10000],["jet-extra-20000",20000]]);
const ALL_ACHIEVEMENT_IDS = ['first-visit','explorer','first-order','collector','founder-50','top-100', ...TENURE_REWARDS.map(([id])=>id), ...JET_REWARDS.map(([id])=>id)];

const PROFILE_SHOP_ITEMS = [
  {
    id: "role-voltage",
    kind: "role",
    label: "VOLTAGE RIDER",
    price: 250
  },
  {
    id: "role-night",
    kind: "role",
    label: "NIGHT SHIFT",
    price: 450
  },
  {
    id: "frame-circuit",
    kind: "frame",
    label: "E-CIRCUIT",
    price: 150,
    color: "#32d7ae"
  },
  {
    id: "frame-scooter",
    kind: "frame",
    label: "SCOOTER PULSE",
    price: 250,
    color: "#a78bfa"
  },
  {
    id: "frame-titanium",
    kind: "frame",
    label: "TITANIUM",
    price: 400,
    color: "#5b9ff0"
  }
];
const PROFILE_SHOP_DDL = [
  `CREATE TABLE IF NOT EXISTS profile_purchases (
      telegram_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('role', 'frame')),
      label TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price > 0),
      created_at TEXT NOT NULL,
      PRIMARY KEY (telegram_id, item_id)
    )`,
  `CREATE TRIGGER IF NOT EXISTS profile_purchase_debit
      AFTER INSERT ON profile_purchases
      BEGIN
        UPDATE users SET tokens = tokens - NEW.price WHERE telegram_id = NEW.telegram_id;
        INSERT INTO jet_transactions (telegram_id, amount, reason, created_at)
        VALUES (NEW.telegram_id, -NEW.price, 'JET Shop · ' || NEW.label, NEW.created_at);
      END`,
  `CREATE TABLE IF NOT EXISTS achievement_xp_grants (
      telegram_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      PRIMARY KEY (telegram_id, achievement_id)
    )`,
  `CREATE TRIGGER IF NOT EXISTS achievement_xp_credit
      AFTER INSERT ON achievement_xp_grants
      BEGIN
        UPDATE users
        SET xp = xp + 100, level = MAX(level, 1 + (xp + 100) / 100)
        WHERE telegram_id = NEW.telegram_id;
      END`,
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Id, X-Admin-Key, X-Telegram-Init-Data, Authorization',
};

const MEMORY_USERS = new Map();
let MEMORY_MAINTENANCE = false;
let d1Initialized = false;

function getD1(env) {
  return env?.DB || env?.alexov_shop_db || null;
}

const NEW_YEAR_CAMPAIGN = 'new-year-2026-12';
// Half-open interval: midnight on December 1 through midnight on January 1 in Kyiv.
const NEW_YEAR_START = Date.parse('2026-12-01T00:00:00+02:00') / 1000;
const NEW_YEAR_END = Date.parse('2027-01-01T00:00:00+02:00') / 1000;

export async function recordCampaignStart(env, message) {
  const user = message?.from;
  const startedAt = message?.date;
  if (message?.chat?.type !== 'private' || !user?.id || user.is_bot ||
      !Number.isSafeInteger(startedAt) || startedAt < NEW_YEAR_START || startedAt >= NEW_YEAR_END) return;

  const db = getD1(env);
  if (!db) throw new Error('campaign-d1-unavailable');
  await db.prepare(`
    INSERT INTO bot_start_campaign_entries (campaign, telegram_id, first_started_at)
    VALUES (?, ?, ?)
    ON CONFLICT(campaign, telegram_id) DO UPDATE SET first_started_at = excluded.first_started_at
    WHERE excluded.first_started_at < bot_start_campaign_entries.first_started_at
  `).bind(NEW_YEAR_CAMPAIGN, String(user.id), startedAt).run();
}

function parseRewardsArray(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
      }
    } catch {
      return raw
        .split(',')
        .map((s) => s.trim().replace(/^\[|\]$|^"|"$/g, ''))
        .filter(Boolean);
    }
  }
  return ['early-rider'];
}

/**
 * Розрахунок автоматично виданих ачівок за вислугою часу перебування в проєкті.
 */
function calculateTenureAchievements(createdAtIso) {
  const elapsedDays = (Date.now() - Date.parse(createdAtIso)) / 86_400_000;
  return TENURE_REWARDS.filter(([, days]) => elapsedDays >= days).map(([id]) => id);
}

const FOUNDER_STATUS_SQL = `telegram_id IN (
  SELECT telegram_id FROM users
  ORDER BY julianday(created_at) ASC, telegram_id ASC LIMIT 50
) AS is_founder`;
const FIRST_HUNDRED_STATUS_SQL = `EXISTS (
  SELECT 1 FROM first_hundred_members m WHERE m.telegram_id = users.telegram_id
) AS is_top_100`;

// The site and its D1 migrations can be deployed separately. Keep login, ranking
// and wallet usable until migration 0016 creates the TOP-100 membership table.
async function firstHundredStatusSQL(db) {
  const table = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='first_hundred_members'").first();
  return table ? FIRST_HUNDRED_STATUS_SQL : '0 AS is_top_100';
}

/**
 * Криптографічна перевірка Telegram WebApp initData (HMAC-SHA-256)
 */
async function verifyTelegramInitData(initDataRaw, botToken) {
  if (!botToken) return null;
  if (!initDataRaw || typeof initDataRaw !== 'string') return null;
  try {
    const params = new URLSearchParams(initDataRaw);
    const hash = params.get('hash');
    if (!hash) return null;

    const pairs = [];
    for (const [key, value] of params.entries()) {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const encoder = new TextEncoder();
    const secretKeyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode('WebAppData'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const secretKeyBuffer = await crypto.subtle.sign('HMAC', secretKeyMaterial, encoder.encode(botToken));

    const hmacKey = await crypto.subtle.importKey(
      'raw',
      secretKeyBuffer,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signatureBuffer = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(dataCheckString));
    const computedHex = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (computedHex !== hash.toLowerCase()) {
      return null;
    }

    const userRaw = params.get('user');
    return userRaw ? JSON.parse(userRaw) : null;
  } catch {
    return null;
  }
}

/**
 * Перевірка авторизації адміністратора (ID: 5905168657) для серверних запитів /api/admin/*
 */
async function isAuthorizedAdminRequest(request, body, env) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return false;
  const key = request.headers.get('X-Admin-Key') ||
    request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (env?.ADMIN_SECRET_KEY && key === env.ADMIN_SECRET_KEY) return true;
  return Boolean(env?.BOT_TOKEN) &&
    await economyIdentity(request, env.BOT_TOKEN, body ?? {}) === ADMIN_TELEGRAM_ID;
}

async function ensureD1Schema(db) {
  if (!db || d1Initialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS users (
          telegram_id TEXT PRIMARY KEY,
          username TEXT DEFAULT '',
          first_name TEXT DEFAULT 'Rider',
          last_name TEXT DEFAULT '',
          photo_url TEXT DEFAULT '',
          tokens INTEGER NOT NULL DEFAULT 100,
          roles TEXT NOT NULL DEFAULT 'RIDER',
          tags TEXT NOT NULL DEFAULT 'RIDER',
          xp INTEGER NOT NULL DEFAULT 50,
          level INTEGER NOT NULL DEFAULT 1,
          rewards TEXT NOT NULL DEFAULT '["early-rider"]',
          created_at TEXT NOT NULL,
          last_login_at TEXT NOT NULL
        )`
      )
      .run();

    // Безпечні міграції колонок для існуючих таблиць
    await db.prepare(`ALTER TABLE users ADD COLUMN roles TEXT NOT NULL DEFAULT 'RIDER'`).run().catch(() => {});
    await db.prepare(`ALTER TABLE users ADD COLUMN rewards TEXT NOT NULL DEFAULT '["early-rider"]'`).run().catch(() => {});

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`
      )
      .run();

    await db
      .prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('maintenance_mode', '0')`)
      .run();

    // jet_transactions table
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS jet_transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          telegram_id TEXT NOT NULL,
          amount INTEGER NOT NULL,
          reason TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`
      )
      .run();

    // Safe migrations for referral and activity reward columns
    await db.prepare(`ALTER TABLE users ADD COLUMN referred_by TEXT DEFAULT ''`).run().catch(() => {});
    await db.prepare(`ALTER TABLE users ADD COLUMN activity_rewarded_at TEXT DEFAULT ''`).run().catch(() => {});
    await db.prepare(`ALTER TABLE users ADD COLUMN session_active_at TEXT DEFAULT ''`).run().catch(() => {});

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO users (
          telegram_id, username, first_name, last_name, photo_url, tokens, roles, tags, xp, level, rewards, created_at, last_login_at
        ) VALUES (?, 'cry1444me', 'IVFX.exe #cry1444me', '', '', 100, '\u2020 FOUNDER \u2020', '\u2020 FOUNDER \u2020', 500, 5, '["early-rider","tenure-7d","tenure-1m","tenure-6m","tenure-1y","founder-seal","god-mode"]', ?, ?)`
      )
      .bind(ADMIN_TELEGRAM_ID, now, now)
      .run();

    await db.prepare(`ALTER TABLE users ADD COLUMN jet_peak INTEGER NOT NULL DEFAULT 100`).run().catch(() => {});
    await db.prepare(`CREATE TRIGGER IF NOT EXISTS users_record_jet_peak
      AFTER UPDATE OF tokens ON users
      WHEN MAX(OLD.tokens, NEW.tokens) > NEW.jet_peak
      BEGIN
        UPDATE users SET jet_peak = MAX(OLD.tokens, NEW.tokens)
        WHERE telegram_id = NEW.telegram_id;
      END;`).run();
    await db.prepare(`UPDATE users SET jet_peak = tokens WHERE tokens > jet_peak`).run();

    await db.prepare(`ALTER TABLE users ADD COLUMN profile_frame_id TEXT NOT NULL DEFAULT ''`).run().catch(() => {});
    await db.prepare(`ALTER TABLE users ADD COLUMN profile_frame_color TEXT NOT NULL DEFAULT ''`).run().catch(() => {});
    for (const statement of PROFILE_SHOP_DDL) await db.prepare(statement).run();
    d1Initialized = true;
  } catch {}
}


const ROLE_ACHIEVEMENT_IDS = "'role-collector-5', 'role-club-elite', 'role-magnate'";
const ROLE_ACHIEVEMENTS_SQL = `SELECT achievement_id FROM achievement_xp_grants
  WHERE telegram_id = ? AND achievement_id IN (${ROLE_ACHIEVEMENT_IDS}) ORDER BY achievement_id`;
const WEB_REWARDS_SQL = `(
  SELECT json_group_array(achievement_id) FROM (
    SELECT event AS achievement_id FROM web_achievement_events WHERE telegram_id = users.telegram_id
    UNION ALL
    SELECT achievement_id FROM achievement_xp_grants
    WHERE telegram_id = users.telegram_id AND achievement_id IN (${ROLE_ACHIEVEMENT_IDS})
  )
) AS web_rewards`;
const SHOP_ROLES_SQL = `(
  SELECT group_concat(purchase.label, ', ') FROM profile_purchases purchase
  WHERE purchase.telegram_id = users.telegram_id AND purchase.kind = 'role'
) AS shop_roles`;
const PUBLIC_ROLES_SQL = `(
  SELECT json_group_array(json_object('id',id,'name',name,'badge_start',badge_start,
    'badge_mid',badge_mid,'badge_end',badge_end,'rarity',rarity))
  FROM (
    SELECT role.id,role.name,role.badge_start,role.badge_mid,role.badge_end,role.rarity
    FROM user_roles owned JOIN shop_roles role ON role.id=owned.role_id
    WHERE owned.telegram_id=users.telegram_id ORDER BY role.price,role.id
  )
) AS public_roles`;

const KNOWN_REWARDS_SQL = ALL_ACHIEVEMENT_IDS.map((id) => "'"+id+"'").join(', ');
const TENURE_RULES_SQL = TENURE_REWARDS.map(([id, days]) => "( '" + id + "', " + days + " )").join(', ');
const JET_RULES_SQL = JET_REWARDS.map(([id, amount]) => "( '" + id + "', " + amount + " )").join(', ');

// A unique grant credits XP inside the same statement. A reset or retry cannot pay it twice.
async function syncAchievementXP(db, telegramId, firstHundredSQL) {
  const hundredStatus = firstHundredSQL ?? await firstHundredStatusSQL(db);
  const query = db.prepare(`
    WITH
      candidate_users AS (
        SELECT *, ${FOUNDER_STATUS_SQL}, ${hundredStatus} FROM users ${telegramId ? 'WHERE telegram_id = ?' : ''}
      ),
      tenure_rules(achievement_id, days) AS (VALUES ${TENURE_RULES_SQL}),
      jet_rules(achievement_id, amount) AS (VALUES ${JET_RULES_SQL}),
      eligible(telegram_id, achievement_id) AS (
        SELECT u.telegram_id,
          CASE WHEN reward.type = 'object' THEN json_extract(reward.value, '$.id')
               ELSE trim(CAST(reward.value AS TEXT), ' []"') END AS achievement_id
        FROM candidate_users u, json_each(
          CASE WHEN json_valid(u.rewards) THEN
            CASE WHEN json_type(u.rewards) = 'array' THEN u.rewards ELSE '["early-rider"]' END
          WHEN trim(COALESCE(u.rewards, '')) = '' THEN '["early-rider"]'
          ELSE '[' || replace(json_quote(u.rewards), ',', '","') || ']' END
        ) reward
        WHERE achievement_id IN (${KNOWN_REWARDS_SQL}) AND achievement_id NOT IN ('first-visit','explorer','first-order','collector','top-100')
        UNION ALL
        SELECT telegram_id, achievement_id FROM candidate_users CROSS JOIN tenure_rules
        WHERE julianday('now') >= julianday(created_at) + days
        UNION ALL
        SELECT telegram_id, achievement_id FROM candidate_users CROSS JOIN jet_rules
        WHERE MAX(tokens, jet_peak) >= amount
        UNION ALL
        SELECT telegram_id, 'founder-50' FROM candidate_users WHERE is_founder
        UNION ALL
        SELECT telegram_id, 'top-100' FROM candidate_users WHERE is_top_100
      )
    INSERT OR IGNORE INTO achievement_xp_grants (telegram_id, achievement_id)
    SELECT e.telegram_id, e.achievement_id FROM eligible e
    WHERE NOT EXISTS (
      SELECT 1 FROM achievement_xp_grants g
      WHERE g.telegram_id = e.telegram_id AND g.achievement_id = e.achievement_id
    )
  `);
  await (telegramId ? query.bind(telegramId) : query).run();
}

async function readProgressProfile(db, telegramId) {
  const hundredStatus = await firstHundredStatusSQL(db);
  await syncAchievementXP(db, telegramId, hundredStatus);
  const row = await db.prepare(`SELECT *, ${FOUNDER_STATUS_SQL}, ${hundredStatus}, ${SHOP_ROLES_SQL}, ${WEB_REWARDS_SQL}
    FROM users WHERE telegram_id = ?`).bind(telegramId).first();
  if (row) {
    try {
      const {results} = await db.prepare('SELECT r.* FROM user_roles u JOIN shop_roles r ON r.id=u.role_id WHERE u.telegram_id=? ORDER BY r.price,r.id').bind(telegramId).all();
      row.owned_roles = results;
      row.shop_roles = '';
    } catch {}
  }
  return mapRowToProfile(row);
}

function shopResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

const TERMS_VERSION = '2026-11-13.5';

async function recordTerms(request, env, token) {
  const body = await request.json().catch(() => null);
  if (!body || !['visit', 'accept'].includes(body.action) || !['uk', 'en'].includes(body.locale)) {
    return shopResponse({ ok: false, error: 'invalid-terms-request' }, 400);
  }
  if (body.version !== TERMS_VERSION) return shopResponse({ ok: false, error: 'terms-version-mismatch' }, 409);

  let subjectType = 'browser';
  let subjectId = body.visitor;
  if (body.initData) {
    const user = await verifyTelegramInitData(body.initData, token);
    const issuedAt = typeof body.initData === 'string' ? Number(new URLSearchParams(body.initData).get('auth_date')) : 0;
    const age = Date.now() / 1000 - issuedAt;
    if (!Number.isSafeInteger(user?.id) || user.id <= 0 || !Number.isSafeInteger(issuedAt) || age < -60 || age > 86_400) {
      return shopResponse({ ok: false, error: 'invalid-telegram-session' }, 401);
    }
    subjectType = 'telegram';
    subjectId = String(user.id);
  } else if (typeof subjectId !== 'string' || !/^[0-9a-f]{32}$/.test(subjectId)) {
    return shopResponse({ ok: false, error: 'invalid-browser-id' }, 400);
  }

  const db = getD1(env);
  if (!db) return shopResponse({ ok: false, error: 'terms-storage-unavailable' }, 503);
  const now = new Date().toISOString();
  const accepted = body.action === 'accept';
  await db.prepare(`INSERT INTO terms_records
    (subject_type, subject_id, policy_version, first_visited_at, terms_accepted, accepted_at, accepted_locale)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (subject_type, subject_id, policy_version) DO UPDATE SET
      terms_accepted = excluded.terms_accepted,
      accepted_at = excluded.accepted_at,
      accepted_locale = excluded.accepted_locale
    WHERE terms_records.terms_accepted = 0 AND excluded.terms_accepted = 1`)
    .bind(subjectType, subjectId, TERMS_VERSION, now, Number(accepted), accepted ? now : null, accepted ? body.locale : null)
    .run();
  return shopResponse({ ok: true });
}

const PROFILE_SESSION = 'alexov_profile_session';
const PROFILE_SESSION_SECONDS = 30 * 24 * 60 * 60;

async function profileSessionKey(token) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode('alexov-profile-session:' + token), {
    name: 'HMAC', hash: 'SHA-256',
  }, false, ['sign', 'verify']);
}

async function createProfileSession(id, token, name = PROFILE_SESSION, lifetime = PROFILE_SESSION_SECONDS) {
  const data = `${id}.${Math.floor(Date.now() / 1000) + lifetime}`;
  const bytes = await crypto.subtle.sign('HMAC', await profileSessionKey(token), new TextEncoder().encode(data));
  const signature = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${name}=${data}.${signature}; Max-Age=${lifetime}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

async function readProfileSession(request, token, name = PROFILE_SESSION) {
  if (!token) return null;
  const prefix = name + '=';
  const value = (request.headers.get('Cookie') || '').split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(prefix))?.slice(prefix.length);
  const parts = value?.match(/^(\d{1,16})\.(\d{1,12})\.([0-9a-f]{64})$/);
  if (!parts || Number(parts[2]) <= Date.now() / 1000) return null;
  const signature = Uint8Array.from(parts[3].match(/../g), (byte) => parseInt(byte, 16));
  return await crypto.subtle.verify('HMAC', await profileSessionKey(token), signature,
    new TextEncoder().encode(parts[1] + '.' + parts[2])) ? parts[1] : null;
}

async function verifyShopLaunch(initData, token) {
  if (typeof initData !== 'string' || !initData || initData.length > 16_384) return null;
  const authDate = Number(new URLSearchParams(initData).get('auth_date'));
  const age = Date.now() / 1000 - authDate;
  if (!Number.isSafeInteger(authDate) || age < -60 || age > 86_400) return null;
  const user = await verifyTelegramInitData(initData, token);
  return Number.isSafeInteger(user?.id) && user.id > 0 ? user : null;
}

const DECEMBER_START = '2026-11-30T22:00:00.000Z';
const DECEMBER_END = '2026-12-31T22:00:00.000Z';
const ROULETTE_SPINS = 3;
const ROULETTE_REWARDS = [
  { id: 'jet', amount: 50 },
  { id: 'cosmetic', item: 'snowline' },
  { id: 'role', item: 'role-street' },
  { id: 'keychain', item: 'gta-keychain' },
];

async function handleDecemberRoulette(request, env, telegramId, preview) {
  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (!['status', 'spin', ...(preview ? ['reset'] : [])].includes(action)) {
    return shopResponse({ ok: false, error: 'invalid-action' }, 400);
  }
  if (Date.now() < Date.parse(DECEMBER_END) && !(preview && body.simulate === true)) {
    return shopResponse({ ok: false, error: 'locked' }, 409);
  }
  const db = getD1(env);
  const mode = preview ? 'preview' : 'live';
  await db.prepare(`CREATE TABLE IF NOT EXISTS december_spins (
    mode TEXT NOT NULL, telegram_id TEXT NOT NULL, attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND ${ROULETTE_SPINS}),
    request_id TEXT NOT NULL, prize TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(mode, telegram_id, attempt), UNIQUE(mode, telegram_id, request_id)
  )`).run();
  if (action === 'reset') {
    await db.prepare('DELETE FROM december_spins WHERE mode = ? AND telegram_id = ?').bind(mode, telegramId).run();
  }
  if (action === 'spin') {
    const id = body.requestId;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return shopResponse({ ok: false, error: 'invalid-id' }, 400);
    if (!preview) {
      if (!await db.prepare('SELECT 1 FROM users WHERE telegram_id = ?').bind(telegramId).first()) {
        return shopResponse({ ok: false, error: 'unauthorized' }, 401);
      }
      await ensureProfileLabTable(db);
      await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS december_single_keychain ON december_spins(prize)
        WHERE mode = 'live' AND prize = 'keychain'`).run();
      await db.prepare(`CREATE TRIGGER IF NOT EXISTS december_live_reward AFTER INSERT ON december_spins
        WHEN NEW.mode = 'live' BEGIN
        UPDATE users SET tokens = tokens + 50 WHERE telegram_id = NEW.telegram_id AND NEW.prize = 'jet';
        INSERT INTO jet_transactions (telegram_id, amount, reason, created_at)
          SELECT NEW.telegram_id, 50, 'New Year giveaway', NEW.created_at WHERE NEW.prize = 'jet';
        INSERT INTO owner_profile_lab (telegram_id, balance, owned)
          SELECT NEW.telegram_id, ${PROFILE_LAB_BALANCE}, '{"snowline":1}' WHERE NEW.prize = 'cosmetic'
          ON CONFLICT(telegram_id) DO UPDATE SET owned = json_set(owned, '$.snowline', 1);
        -- The existing role purchase triggers debit the role's price. Cover it in the same transaction.
        UPDATE users SET tokens = tokens + (SELECT price FROM shop_roles WHERE id = 'role-street')
          WHERE telegram_id = NEW.telegram_id AND NEW.prize = 'role';
        INSERT INTO user_roles (telegram_id, role_id)
          SELECT NEW.telegram_id, 'role-street' WHERE NEW.prize = 'role';
      END`).run();
    }

    const roll = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
    const candidate = roll < .01 ? 'keychain' : roll < .13 ? 'role' : roll < .35 ? 'cosmetic' : 'jet';
    const eligiblePrize = preview ? '?' : `CASE
      WHEN ? = 'keychain' AND NOT EXISTS (SELECT 1 FROM december_spins WHERE mode = 'live' AND prize = 'keychain') THEN 'keychain'
      WHEN ? = 'role' AND EXISTS (SELECT 1 FROM shop_roles WHERE id = 'role-street')
        AND NOT EXISTS (SELECT 1 FROM user_roles WHERE telegram_id = ? AND role_id = 'role-street') THEN 'role'
      WHEN ? = 'cosmetic' AND NOT EXISTS (SELECT 1 FROM owner_profile_lab WHERE telegram_id = ? AND json_extract(owned, '$.snowline') = 1)
        THEN 'cosmetic' ELSE 'jet' END`;
    const prizeParams = preview ? [candidate] : [candidate, candidate, telegramId, candidate, telegramId];
    // One SQLite statement serializes the three-spin limit, prize selection and reward trigger.
    await db.prepare(`INSERT INTO december_spins (mode, telegram_id, attempt, request_id, prize)
      SELECT ?, ?, next_attempt, ?, ${eligiblePrize}
      FROM (SELECT coalesce(max(attempt), 0) + 1 AS next_attempt FROM december_spins WHERE mode = ? AND telegram_id = ?)
      WHERE next_attempt <= ${ROULETTE_SPINS} ON CONFLICT DO NOTHING`)
      .bind(mode, telegramId, id, ...prizeParams, mode, telegramId).run();
  }
  const { results } = await db.prepare(`SELECT attempt, request_id, prize FROM december_spins
    WHERE mode = ? AND telegram_id = ? ORDER BY attempt`).bind(mode, telegramId).all();
  return shopResponse({ ok: true, remaining: ROULETTE_SPINS - results.length,
    prizes: results.map(row => ({ attempt: row.attempt, ...ROULETTE_REWARDS.find(reward => reward.id === row.prize) })),
    awardedAttempt: action === 'spin' ? results.find(row => row.request_id === body.requestId)?.attempt ?? null : null,
  });
}

async function recordDecemberEntry(env, profile, now = new Date().toISOString()) {
  const telegramId = String(profile.id);
  if (OWNER_PREVIEW || !env.DECEMBER_GIVEAWAY || telegramId === ADMIN_TELEGRAM_ID ||
      now < DECEMBER_START || now >= DECEMBER_END) return;
  await env.DECEMBER_GIVEAWAY.prepare(`INSERT INTO december_entries
    (telegram_id, username, first_name, last_name, account_type, registered_at, entered_at,
      jet_balance, active_role_id, roles, level, xp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(telegram_id) DO NOTHING`)
    .bind(telegramId, profile.username || '', profile.firstName || '', profile.lastName || '',
      Date.parse(profile.createdAt) >= Date.parse(DECEMBER_START) ? 'new' : 'returning',
      profile.createdAt, now, profile.tokens, profile.activeRole?.id ?? null,
      JSON.stringify(profile.roles), profile.level, profile.xp).run();
}

async function handleProfile(request, env, token) {
  const db = getD1(env);
  let profile;
  let cookie;
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  const initData = (typeof body?.initData === 'string' && body.initData) || request.headers.get('X-Telegram-Init-Data') || '';
  const user = await verifyShopLaunch(initData, token);
  if (user) {
    const params = new URLSearchParams(initData);
    profile = await upsertUserInD1(env, user);
    if (db && profile) {
      const referrer = params.get('start_param')?.match(/^ref_(\d+)$/)?.[1];
      const userId = String(user.id);
      if (referrer && referrer !== userId) {
        const updated = await db.prepare(`UPDATE users SET referred_by = ?, tokens = tokens + 100
          WHERE telegram_id = ? AND COALESCE(referred_by, '') = ''
          AND EXISTS (SELECT 1 FROM users WHERE telegram_id = ?) RETURNING telegram_id`)
          .bind(referrer, userId, referrer).first();
        if (updated) {
          await db.prepare('UPDATE users SET tokens = tokens + 100 WHERE telegram_id = ?').bind(referrer).run();
          await insertJetTransaction(db, userId, 100, 'Реферальний бонус');
          await insertJetTransaction(db, referrer, 100, 'Реферальний бонус');
          profile = await readProgressProfile(db, userId);
        }
      }
    }
    cookie = await createProfileSession(user.id, token);
  } else {
    const id = await readProfileSession(request, token);
    if (!id) return shopResponse({ ok: true, success: true, authenticated: false, isAdmin: false, telegram_id: null, profile: null });
    if (db) await ensureD1Schema(db);
    profile = db ? await readProgressProfile(db, id) : MEMORY_USERS.get(id);
  }
  if (!profile) return shopResponse({ ok: false, error: 'profile-unavailable' }, 404);
  if (db) {
    await db.prepare("INSERT OR IGNORE INTO web_achievement_events(telegram_id,event) VALUES(?,'first-visit')").bind(String(profile.id)).run();
    profile = await readProgressProfile(db,String(profile.id));
  }
  await recordDecemberEntry(env,profile).catch(error => console.error("December entry write failed", String(error)));
  const response = shopResponse({ ok: true, success: true, authenticated: true,
    isAdmin: String(profile.id) === ADMIN_TELEGRAM_ID, telegram_id: String(profile.id),
    profile, maintenanceMode: await getMaintenanceState(env) });
  if (cookie) response.headers.set('Set-Cookie', cookie);
  return response;
}

async function handleProfileShop(request, env, token) {
  const body = await request.json().catch(() => null);
  const signedUser = await verifyTelegramInitData(body?.initData, token);
  const signedAt = Number(typeof body?.initData === 'string' && new URLSearchParams(body.initData).get('auth_date'));
  const ageSeconds = Date.now() / 1000 - signedAt;
  if (!signedUser?.id || !Number.isFinite(signedAt) || ageSeconds > 86_400 || ageSeconds < -60) {
    return shopResponse({ ok: false, error: 'telegram-auth' }, 401);
  }
  const telegramId = String(signedUser.id);
  const db = getD1(env);
  if (!db) return shopResponse({ ok: false, error: 'unavailable' }, 503);
  await ensureD1Schema(db);

  const item = PROFILE_SHOP_ITEMS.find(({ id }) => id === body.itemId);
  if (body.action === 'buy' && item?.kind === 'role') {
    const result = await handleRoleEconomy(new Request(new URL('/api/shop/buy-role', request.url), {method:'POST',headers:request.headers,body:JSON.stringify({initData:body.initData,role_id:item.id})}),env,token);
    if (!result.ok) return result;
    body.action = 'list';
  }
  if (body.action === 'buy' && item) {
    // Selecting from users guards the balance and the trigger debits and logs this exact purchase.
    await db.prepare(`INSERT OR IGNORE INTO profile_purchases
      (telegram_id, item_id, kind, label, price, created_at)
      SELECT telegram_id, ?, ?, ?, ?, ? FROM users WHERE telegram_id = ? AND tokens >= ?`)
      .bind(item.id, item.kind, item.label, item.price, new Date().toISOString(), telegramId, item.price)
      .run();
    const purchase = await db.prepare(`SELECT 1 FROM profile_purchases WHERE telegram_id = ? AND item_id = ?`)
      .bind(telegramId, item.id).first();
    if (!purchase) return shopResponse({ ok: false, error: 'insufficient-jet' }, 409);
  } else if (body.action === 'equip' && (item?.kind === 'frame' || body.itemId === '')) {
    const color = body.color || item?.color || '';
    if (item && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) {
      return shopResponse({ ok: false, error: 'invalid-color' }, 400);
    }
    const frameId = item?.id || '';
    const updated = await db.prepare(`UPDATE users SET profile_frame_id = ?, profile_frame_color = ?
      WHERE telegram_id = ? AND (? = '' OR EXISTS (
        SELECT 1 FROM profile_purchases WHERE telegram_id = ? AND item_id = ? AND kind = 'frame'
      )) RETURNING telegram_id`)
      .bind(frameId, item ? color.toLowerCase() : '', telegramId, frameId, telegramId, frameId)
      .first();
    if (!updated) return shopResponse({ ok: false, error: 'not-owned' }, 403);
  } else if (body.action !== 'list') {
    return shopResponse({ ok: false, error: 'invalid-item' }, 400);
  }

  const profile = await readProgressProfile(db, telegramId);
  if (!profile) return shopResponse({ ok: false, error: 'missing-profile' }, 404);
  const { results } = await db.prepare(`SELECT item_id FROM profile_purchases WHERE telegram_id = ?`)
    .bind(telegramId).all();
  const owned = results.map((row) => row.item_id);
  try {
    const roles = await db.prepare('SELECT role_id FROM user_roles WHERE telegram_id=?').bind(telegramId).all();
    owned.push(...roles.results.map(row=>row.role_id));
  } catch {}
  return shopResponse({ ok: true, profile, catalog: PROFILE_SHOP_ITEMS, owned: [...new Set(owned)] });
}

const PROFILE_LAB_COSMETICS = [
  { id: 'workshop-frost-fir', kind: 'effect', uk: 'Хвоя в інеї', en: 'Frosted Fir', price: 135 },
  { id: 'workshop-ember-chain', kind: 'effect', uk: 'Ланцюг у жарі', en: 'Ember Chain', price: 185 },
  { id: 'workshop-silver-dragon', kind: 'effect', uk: 'Срібний дракон', en: 'Silver Dragon', price: 310 },
  { id: 'workshop-cedar-lanterns', kind: 'effect', uk: 'Кедрові ліхтарі', en: 'Cedar Lanterns', price: 190 },
  { id: 'workshop-amethyst-vines', kind: 'effect', uk: 'Аметистові терни', en: 'Amethyst Thorns', price: 230 },
  { id: 'workshop-copper-bells', kind: 'effect', uk: 'Мідні дзвони', en: 'Copper Bells', price: 210 },
  { id: 'workshop-silver-chain', kind: 'frame', uk: 'Кована срібна рамка', en: 'Forged Silver Frame', price: 145 },
  { id: 'workshop-ember-iron', kind: 'frame', uk: 'Розпечене залізо', en: 'Ember Iron', price: 195 },
  { id: 'workshop-brass-fir', kind: 'frame', uk: 'Латунь і хвоя', en: 'Brass and Fir', price: 175 },
  { id: 'workshop-frost-steel', kind: 'frame', uk: 'Крижана сталь', en: 'Frosted Steel', price: 205 },
  { id: 'crest-ice-panel', kind: 'panel', uk: 'Крижаний оберіг', en: 'Ice Ward', price: 25 },
  { id: 'crest-ice-banner', kind: 'banner', uk: 'Тло «Крижаний оберіг»', en: 'Ice Ward Backdrop', price: 95 },
  { id: 'crest-ice-frame', kind: 'frame', uk: 'Рамка «Крижаний оберіг»', en: 'Ice Ward Frame', price: 105 },
  { id: 'crest-ice-effect', kind: 'effect', uk: 'Ефект «Крижаний оберіг»', en: 'Ice Ward Effect', price: 110 },
  { id: 'crest-circuit-panel', kind: 'panel', uk: 'Синій контур', en: 'Blue Circuit', price: 73 },
  { id: 'crest-circuit-banner', kind: 'banner', uk: 'Тло «Синій контур»', en: 'Blue Circuit Backdrop', price: 110 },
  { id: 'crest-circuit-frame', kind: 'frame', uk: 'Рамка «Синій контур»', en: 'Blue Circuit Frame', price: 120 },
  { id: 'crest-circuit-effect', kind: 'effect', uk: 'Ефект «Синій контур»', en: 'Blue Circuit Effect', price: 125 },
  { id: 'crest-rose-panel', kind: 'panel', uk: 'Багряна печатка', en: 'Crimson Seal', price: 81 },
  { id: 'crest-rose-banner', kind: 'banner', uk: 'Тло «Багряна печатка»', en: 'Crimson Seal Backdrop', price: 125 },
  { id: 'crest-rose-frame', kind: 'frame', uk: 'Рамка «Багряна печатка»', en: 'Crimson Seal Frame', price: 135 },
  { id: 'crest-rose-effect', kind: 'effect', uk: 'Ефект «Багряна печатка»', en: 'Crimson Seal Effect', price: 140 },
  { id: 'crest-iris-panel', kind: 'panel', uk: 'Лілове затемнення', en: 'Violet Eclipse', price: 89 },
  { id: 'crest-iris-banner', kind: 'banner', uk: 'Тло «Лілове затемнення»', en: 'Violet Eclipse Backdrop', price: 140 },
  { id: 'crest-iris-frame', kind: 'frame', uk: 'Рамка «Лілове затемнення»', en: 'Violet Eclipse Frame', price: 150 },
  { id: 'crest-iris-effect', kind: 'effect', uk: 'Ефект «Лілове затемнення»', en: 'Violet Eclipse Effect', price: 155 },
  { id: 'crest-amber-panel', kind: 'panel', uk: 'Пилова корона', en: 'Dust Crown', price: 97 },
  { id: 'crest-amber-banner', kind: 'banner', uk: 'Тло «Пилова корона»', en: 'Dust Crown Backdrop', price: 155 },
  { id: 'crest-amber-frame', kind: 'frame', uk: 'Рамка «Пилова корона»', en: 'Dust Crown Frame', price: 165 },
  { id: 'crest-amber-effect', kind: 'effect', uk: 'Ефект «Пилова корона»', en: 'Dust Crown Effect', price: 170 },
  { id: 'crest-jade-panel', kind: 'panel', uk: 'Нефритовий знак', en: 'Jade Mark', price: 105 },
  { id: 'crest-steel-panel', kind: 'panel', uk: 'Сталевий шеврон', en: 'Steel Chevron', price: 113 },
  { id: 'crest-magenta-panel', kind: 'panel', uk: 'Рожевий розряд', en: 'Pink Arc', price: 121 },
  { id: 'crest-pearl-panel', kind: 'panel', uk: 'Перлинна сфера', en: 'Pearl Orbit', price: 129 },
  { id: 'crest-onyx-panel', kind: 'panel', uk: 'Оніксовий шип', en: 'Onyx Thorn', price: 137 },
  {"id":"lancet","kind":"effect","uk":"Готичні арки","en":"Gothic Arches","price":150},
  {"id":"winglet","kind":"effect","uk":"Срібні крила","en":"Silver Wings","price":195},
  {"id":"moonphase","kind":"effect","uk":"Фази Місяця","en":"Moon Phases","price":175},
  {"id":"rivets","kind":"effect","uk":"Сталевий ланцюг","en":"Steel Links","price":125},
  {"id":"flare","kind":"effect","uk":"Зоряні спалахи","en":"Star Flares","price":155},
  {"id":"frostpoint","kind":"effect","uk":"Крижане вістря","en":"Ice Spires","price":185},
  {"id":"chapel","kind":"banner","uk":"Готична каплиця","en":"Gothic Chapel","price":180},
  {"id":"spectrum","kind":"banner","uk":"Веселкова призма","en":"Rainbow Prism","price":195},
  {"id":"tidal","kind":"banner","uk":"Нічний приплив","en":"Midnight Tide","price":160},
  {"id":"gilt","kind":"banner","uk":"Сусальне золото","en":"Gold Leaf","price":350},
  {"id":"obsidian","kind":"frame","uk":"Обсидіановий хром","en":"Obsidian Chrome","price":165},
  {"id":"sovereign","kind":"frame","uk":"Золота корона","en":"Gold Crown","price":285},
  {"id":"vesper","kind":"panel","uk":"Вечірня каплиця","en":"Vesper","price":75},
  {"id":"halo","kind":"panel","uk":"Сонячний диск","en":"Solar Disc","price":90},
  {"id":"reef","kind":"panel","uk":"Лагуна","en":"Lagoon","price":105},
  {"id":"shift","kind":"panel","uk":"Спектр","en":"Spectrum","price":120},
  {"id":"forge","kind":"panel","uk":"Розпечена сталь","en":"Hot Steel","price":135},
  {"id":"sleet","kind":"panel","uk":"Мокрий сніг","en":"Sleet","price":150},
  {"id":"spire","kind":"panel","uk":"Мідний шпиль","en":"Copper Spire","price":165},
  {"id":"facets","kind":"panel","uk":"Кришталь","en":"Crystal","price":180},
  { id: 'snowline', kind: 'banner', uk: 'Снігова лінія', en: 'Snowline', price: 90 },
  { id: 'fir', kind: 'banner', uk: 'Зимовий ліс', en: 'Winter Forest', price: 140 },
  { id: 'gold', kind: 'banner', uk: 'Золота ніч', en: 'Golden Night', price: 210 },
  { id: 'thorn', kind: 'banner', uk: 'Чорний терен', en: 'Blackthorn', price: 280 },
  { id: 'coalfield', kind: 'banner', uk: 'Розжарене вугілля', en: 'Ember Field', price: 95 },
  { id: 'aurora', kind: 'banner', uk: 'Полярне сяйво', en: 'Polar Aurora', price: 120 },
  { id: 'ultraviolet', kind: 'banner', uk: 'Ультрафіолет', en: 'Ultraviolet', price: 135 },
  { id: 'copperhide', kind: 'banner', uk: 'Мідна патина', en: 'Copper Patina', price: 155 },
  { id: 'frostglass', kind: 'banner', uk: 'Крижане скло', en: 'Frost Glass', price: 180 },
  { id: 'silverrain', kind: 'banner', uk: 'Срібний дощ', en: 'Silver Rain', price: 195 },
  { id: 'evergreen', kind: 'frame', uk: 'Хвойний вінок', en: 'Evergreen Wreath', price: 150 },
  { id: 'blackchrome', kind: 'frame', uk: 'Чорний хром', en: 'Black Chrome', price: 230 },
  { id: 'goldforge', kind: 'frame', uk: 'Коване золото', en: 'Forged Gold', price: 190 },
  { id: 'violetarc', kind: 'frame', uk: 'Фіолетова дуга', en: 'Violet Arc', price: 165 },
  { id: 'icecarve', kind: 'frame', uk: 'Різьблена крига', en: 'Carved Ice', price: 140 },
  { id: 'emberwire', kind: 'frame', uk: 'Жар', en: 'Ember Wire', price: 175 },
  { id: 'steelchain', kind: 'frame', uk: 'Сталевий ланцюг', en: 'Steel Chain', price: 145 },
  { id: 'emeraldcut', kind: 'frame', uk: 'Смарагд', en: 'Emerald Cut', price: 200 },
  { id: 'copperweld', kind: 'frame', uk: 'Мідний шов', en: 'Copper Weld', price: 155 },
  { id: 'tealchrome', kind: 'frame', uk: 'Бірюзовий хром', en: 'Teal Chrome', price: 185 },
  { id: 'garland', kind: 'effect', uk: 'Вогні на хвої', en: 'Evergreen Lights', price: 170 },
  { id: 'gargoyle', kind: 'effect', uk: 'Нічний вартовий', en: 'Night Sentinel', price: 320 },
];
const isArchivedProfileEffect = (item) => item.kind === 'effect' &&
  !['garland', 'gargoyle'].includes(item.id) && !item.id.startsWith('workshop-');
const PROFILE_LAB_BALANCE = 1200;
const PROFILE_LAB_STATUS_LENGTH = 120;

async function ensureProfileLabTable(db) {
  // Preview shares D1 with production, but only this table holds preview changes.
  await db.prepare(`CREATE TABLE IF NOT EXISTS owner_profile_lab (
    telegram_id TEXT PRIMARY KEY, balance INTEGER NOT NULL CHECK (balance >= 0),
    owned TEXT NOT NULL DEFAULT '{}', equipped TEXT NOT NULL DEFAULT '{}'
  )`).run();
}

function readLabLook(raw) {
  // Metadata lives with the preview look so rows from the first preview need no migration.
  const { status = '', seenAt = 0, ...outfit } = JSON.parse(raw ?? '{}');
  return { outfit, status, online: seenAt > 0 && Date.now() - seenAt < 120_000 };
}

async function handleOwnerProfileLab(request, env, telegramId) {
  const db = getD1(env);
  if (!db) return shopResponse({ ok: false, error: 'unavailable' }, 503);
  if (!['GET', 'POST'].includes(request.method)) return shopResponse({ ok: false, error: 'method' }, 405);
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  if (request.method === 'POST' && (!body || request.headers.get('Origin') !== new URL(request.url).origin)) {
    return shopResponse({ ok: false, error: 'invalid-request' }, 400);
  }

  await ensureProfileLabTable(db);
  if (body?.action === 'presence' || body?.action === 'status') {
    const isStatus = body.action === 'status';
    const status = typeof body.status === 'string' ? body.status.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : null;
    if (isStatus && (status === null || [...status].length > PROFILE_LAB_STATUS_LENGTH)) {
      return shopResponse({ ok: false, error: 'invalid-status' }, 400);
    }
    const key = isStatus ? '$.status' : '$.seenAt';
    const value = isStatus ? status : Date.now();
    await db.prepare(`INSERT INTO owner_profile_lab (telegram_id, balance, equipped)
      VALUES (?, ?, json_set('{}', ?, ?)) ON CONFLICT(telegram_id) DO UPDATE SET equipped = json_set(equipped, ?, ?)`)
      .bind(telegramId, PROFILE_LAB_BALANCE, key, value, key, value).run();
    return isStatus ? shopResponse({ ok: true, status }) : new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  const { results: roles } = OWNER_PREVIEW ? await db.prepare('SELECT * FROM shop_roles ORDER BY price, id').all() : { results: [] };
  const { results: realRoles } = OWNER_PREVIEW ? await db.prepare('SELECT role_id FROM user_roles WHERE telegram_id = ?').bind(telegramId).all() : { results: [] };
  const ownedRoles = new Set(realRoles.map(row => row.role_id));
  const catalog = [...PROFILE_LAB_COSMETICS, ...roles.map(role => ({
    id: role.id, kind: 'role', price: role.price, uk: role.name, en: role.name, role,
  }))].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  if (body) {
    const item = catalog.find(entry => entry.id === body.itemId && entry.kind === body.kind);
    const validClear = body.action === 'clear' &&
      (['banner', 'frame', 'effect', 'panel'].includes(body.kind) || (OWNER_PREVIEW && body.kind === 'role'));
    if (!validClear && (!item || !['buy', 'equip'].includes(body.action))) {
      return shopResponse({ ok: false, error: 'invalid-item' }, 400);
    }
    if (body.action === 'buy' && isArchivedProfileEffect(item)) {
      return shopResponse({ ok: false, error: 'invalid-item' }, 400);
    }
    await db.prepare('INSERT OR IGNORE INTO owner_profile_lab (telegram_id, balance) VALUES (?, ?)')
      .bind(telegramId, PROFILE_LAB_BALANCE).run();
    const slot = '$.' + body.kind;
    if (validClear && body.kind === 'role') {
      await db.prepare(`UPDATE owner_profile_lab SET equipped = json_set(equipped, '$.role', '') WHERE telegram_id = ?`)
        .bind(telegramId).run();
    } else if (validClear) {
      await db.prepare('UPDATE owner_profile_lab SET equipped = json_remove(equipped, ?) WHERE telegram_id = ?')
        .bind(slot, telegramId).run();
    } else if (item.kind === 'role' && ownedRoles.has(item.id)) {
      await db.prepare('UPDATE owner_profile_lab SET equipped = json_set(equipped, ?, ?) WHERE telegram_id = ?')
        .bind(slot, item.id, telegramId).run();
    } else {
      const ownedPath = '$.' + JSON.stringify(item.id);
      if (body.action === 'buy') {
        const purchase = await db.prepare(`UPDATE owner_profile_lab
          SET balance = balance - ?, owned = json_set(owned, ?, 1), equipped = json_set(equipped, ?, ?)
          WHERE telegram_id = ? AND balance >= ? AND json_extract(owned, ?) IS NULL
          RETURNING balance`)
          .bind(item.price, ownedPath, slot, item.id, telegramId, item.price, ownedPath).first();
        if (!purchase) {
          const owned = await db.prepare('SELECT json_extract(owned, ?) AS owned FROM owner_profile_lab WHERE telegram_id = ?')
            .bind(ownedPath, telegramId).first();
          if (!owned?.owned) return shopResponse({ ok: false, error: 'insufficient-jet' }, 409);
        }
      } else {
        const equipped = await db.prepare(`UPDATE owner_profile_lab SET equipped = json_set(equipped, ?, ?)
          WHERE telegram_id = ? AND json_extract(owned, ?) = 1 RETURNING telegram_id`)
          .bind(slot, item.id, telegramId, ownedPath).first();
        if (!equipped) return shopResponse({ ok: false, error: 'not-owned' }, 403);
      }
    }
  }

  const state = await db.prepare('SELECT balance, owned, equipped FROM owner_profile_lab WHERE telegram_id = ?')
    .bind(telegramId).first();
  const { outfit, status } = readLabLook(state?.equipped);
  if (!OWNER_PREVIEW) delete outfit.role;
  const owned = [...new Set([...Object.keys(JSON.parse(state?.owned ?? '{}')), ...ownedRoles])];
  // Retired effects leave the store, while existing owners can still use them.
  const available = catalog.filter(item => !isArchivedProfileEffect(item) || owned.includes(item.id));
  return shopResponse({ ok: true, catalog: available, balance: state?.balance ?? PROFILE_LAB_BALANCE, status,
    owned, equipped: outfit });
}

function mapRowToProfile(row) {
  if (!row) return null;
  const tgId = String(row.telegram_id || row.id || '');
  const isAdmin = tgId === ADMIN_TELEGRAM_ID;
  const defaultRole = isAdmin ? '\u2020 FOUNDER \u2020' : 'RIDER';
  const originalRoles = String(row.roles || row.tags || defaultRole).trim() || defaultRole;
  const rolesStr = [...new Set([originalRoles, row.shop_roles].filter(Boolean).join(',').split(',').map((role) => role.trim()))].join(', ');
  const primaryRole =
    rolesStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)[0] || defaultRole;
  const baseRewards = parseRewardsArray(row.rewards)
    .filter((id) => (id !== 'founder-50' || row.is_founder === undefined)
      && (id !== 'top-100' || row.is_top_100 === undefined));
  const jetPeak = Math.max(Number(row.tokens ?? 100), Number(row.jet_peak ?? row.jetPeak ?? 100));
  const jetRewards = JET_REWARDS.filter(([, threshold]) => jetPeak >= threshold).map(([id]) => id);
  const tenureRewards = calculateTenureAchievements(row.created_at || row.createdAt);
  const webIds = ['first-visit','explorer','first-order','collector'];
  const rewardsList = Array.from(new Set([...baseRewards.filter(id=>ALL_ACHIEVEMENT_IDS.includes(id) && !webIds.includes(id)), ...tenureRewards, ...jetRewards, ...parseRewardsArray(row.web_rewards || '[]')]));
  if (row.is_founder) rewardsList.push('founder-50');
  if (row.is_top_100) rewardsList.push('top-100');

  return {
    id: tgId,
    telegram_id: tgId,
    firstName: row.first_name || row.firstName || 'Rider',
    lastName: row.last_name || row.lastName || '',
    username: row.username || '',
    photoUrl: row.photo_url || row.photoUrl || '',
    tokens: typeof row.tokens === 'number' ? row.tokens : Number(row.tokens ?? 100),
    jetPeak,
    frameId: row.profile_frame_id || '',
    frameColor: row.profile_frame_color || '',
    ownedRoles: row.owned_roles || [],
    activeRole: row.owned_roles?.find(role => role.id === row.active_role_id) || null,
    xp: typeof row.xp === 'number' ? row.xp : Number(row.xp ?? (isAdmin ? 500 : 50)),
    level: typeof row.level === 'number' ? row.level : Number(row.level ?? (isAdmin ? 5 : 1)),
    roles: rolesStr,
    tags: row.tags || rolesStr,
    rankTitleUk: primaryRole,
    rankTitleEn: primaryRole,
    rewards: rewardsList,
    ordersCount: Number(row.orders_count ?? row.ordersCount ?? 0),
    isAdmin,
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
    lastLoginAt: row.last_login_at || row.lastLoginAt || new Date().toISOString(),
  };
}

function toPublicLeaderboardEntry(row, index) {
  let ownedRoles = [];
  try {
    const parsed = JSON.parse(row.public_roles || '[]');
    if (Array.isArray(parsed)) ownedRoles = parsed;
  } catch {}
  row.owned_roles = ownedRoles;
  const profile = mapRowToProfile(row);
  const publicName = (value) => String(value || '').replace(/@[a-z0-9_]{5,32}\b/gi, '').trim();
  return {
    rank: index + 1,
    firstName: publicName(row.first_name ?? row.firstName) || 'Гравець',
    lastName: publicName(profile.lastName),
    photoUrl: profile.photoUrl,
    tokens: profile.tokens,
    roles: profile.roles,
    ownedRoles,
    activeRole: profile.activeRole,
    tags: row.tags,
    rewards: profile.rewards,
    level: profile.level,
    xp: profile.xp,
    daysInProject: Math.max(0, Number(row.days_in_project) || 0),
    frameId: profile.frameId,
    frameColor: profile.frameColor,
  };
}

/**
 * Авторизація та реєстрація користувача в D1.
 * ВАЖЛИВО: Ніколи не приймає tokens, roles, tags, level, xp, rewards з клієнта —
 * ці поля зберігаються і змінюються виключно на сервері!
 */
async function upsertUserInD1(env, rawUser) {
  const tgId = String(rawUser?.id || rawUser?.telegram_id || '').trim();
  if (!tgId) return null;

  const now = new Date().toISOString();
  const isAdmin = tgId === ADMIN_TELEGRAM_ID;
  const username = String(rawUser.username || '').replace(/^@/, '').trim();
  const firstName = String(rawUser.first_name || rawUser.firstName || 'Rider').trim();
  const lastName = String(rawUser.last_name || rawUser.lastName || '').trim();
  const photoUrl = String(rawUser.photo_url || rawUser.photoUrl || '').trim();
  const defaultRoles = isAdmin ? '\u2020 FOUNDER \u2020' : 'RIDER';
  const defaultXp = isAdmin ? 500 : 50;
  const defaultLevel = isAdmin ? 5 : 1;
  const defaultRewards = isAdmin
    ? '["early-rider","tenure-7d","tenure-1m","tenure-6m","tenure-1y","founder-seal","god-mode"]'
    : '["early-rider"]';

  const db = getD1(env);
  if (db) {
    await ensureD1Schema(db);
    const existing = await db
      .prepare(`SELECT * FROM users WHERE telegram_id = ?`)
      .bind(tgId)
      .first();

    if (!existing) {
      await db
        .prepare(
          `INSERT INTO users (
            telegram_id, username, first_name, last_name, photo_url, tokens, roles, tags, xp, level, rewards, created_at, last_login_at
          ) VALUES (?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          tgId,
          username,
          firstName,
          lastName,
          photoUrl,
          defaultRoles,
          defaultRoles,
          defaultXp,
          defaultLevel,
          defaultRewards,
          now,
          now
        )
        .run();
      // Log starting bonus transaction for new users
      await insertJetTransaction(db, tgId, 100, 'Стартовий бонус за реєстрацію (+100 JET)');
    } else {
      const updatedUsername = username || existing.username || '';
      const updatedFirstName = firstName || existing.first_name || 'Rider';
      const updatedLastName = lastName || existing.last_name || '';
      const updatedPhotoUrl = photoUrl || existing.photo_url || '';

      await db
        .prepare(
          `UPDATE users
           SET username = ?, first_name = ?, last_name = ?, photo_url = ?, session_active_at = COALESCE(NULLIF(session_active_at, ''), ?), last_login_at = ?
           WHERE telegram_id = ?`
        )
        .bind(updatedUsername, updatedFirstName, updatedLastName, updatedPhotoUrl, now, now, tgId)
        .run();
    }

    const mapped = await readProgressProfile(db, tgId);
    if (mapped) MEMORY_USERS.set(tgId, mapped);
    return mapped;
  }

  const prev = MEMORY_USERS.get(tgId);
  const tenureRewards = calculateTenureAchievements(prev?.createdAt || now);
  const basePrevRewards = prev?.rewards || JSON.parse(defaultRewards);
  const mergedMemoryRewards = Array.from(new Set([...basePrevRewards, ...tenureRewards]));

  const record = mapRowToProfile({
    telegram_id: tgId,
    username: username || prev?.username || '',
    first_name: firstName || prev?.firstName || 'Rider',
    last_name: lastName || prev?.lastName || '',
    photo_url: photoUrl || prev?.photoUrl || '',
    tokens: typeof prev?.tokens === 'number' ? prev.tokens : 100,
    xp: typeof prev?.xp === 'number' ? prev.xp : defaultXp,
    level: typeof prev?.level === 'number' ? prev.level : defaultLevel,
    roles: isAdmin ? '\u2020 FOUNDER \u2020' : (prev?.roles || prev?.tags || defaultRoles),
    tags: isAdmin ? '\u2020 FOUNDER \u2020' : (prev?.tags || prev?.roles || defaultRoles),
    rewards: mergedMemoryRewards,
    created_at: prev?.createdAt || now,
    last_login_at: now,
  });
  MEMORY_USERS.set(tgId, record);
  return record;
}

/**
 * Вставка запису транзакції JET в таблицю jet_transactions.
 */
async function insertJetTransaction(db, telegramId, amount, reason) {
  if (!db || !telegramId || !amount) return;
  try {
    const now = new Date().toISOString();
    await db
      .prepare(`INSERT INTO jet_transactions (telegram_id, amount, reason, created_at) VALUES (?, ?, ?, ?)`)
      .bind(String(telegramId), Number(amount), String(reason), now)
      .run();
  } catch {}
}

/**
 * Серверна функція оновлення даних користувача в D1 (викликається тільки після перевірки прав адміністратора)
 */
async function updateUserRecordServerSide(env, payload) {
  const targetId = String(payload?.targetId || payload?.telegram_id || '').trim();
  if (!targetId) return null;

  const now = new Date().toISOString();
  const db = getD1(env);

  if (db) {
    await ensureD1Schema(db);
    let existing = await db
      .prepare(`SELECT * FROM users WHERE telegram_id = ?`)
      .bind(targetId)
      .first();

    if (!existing) {
      await db
        .prepare(
          `INSERT INTO users (
            telegram_id, username, first_name, last_name, photo_url, tokens, roles, tags, xp, level, rewards, created_at, last_login_at
          ) VALUES (?, ?, ?, '', '', 100, 'RIDER', 'RIDER', 50, 1, '["early-rider"]', ?, ?)`
        )
        .bind(
          targetId,
          String(payload?.username || '').replace(/^@/, '').trim(),
          String(payload?.firstName || 'Rider').trim(),
          now,
          now
        )
        .run();
      existing = await db
        .prepare(`SELECT * FROM users WHERE telegram_id = ?`)
        .bind(targetId)
        .first();
    }

    let nextTokens = Number(existing?.tokens ?? 100);
    if (typeof payload?.tokens === 'number' && !Number.isNaN(payload.tokens)) {
      nextTokens = Math.max(0, Math.floor(payload.tokens));
    } else if (typeof payload?.deltaTokens === 'number' && !Number.isNaN(payload.deltaTokens)) {
      nextTokens = Math.max(0, Math.floor(nextTokens + payload.deltaTokens));
    }

    let nextLevel = Number(existing?.level ?? 1);
    if (typeof payload?.level === 'number' && !Number.isNaN(payload.level)) {
      nextLevel = Math.max(1, Math.floor(payload.level));
    } else if (typeof payload?.deltaLevel === 'number' && !Number.isNaN(payload.deltaLevel)) {
      nextLevel = Math.max(1, Math.floor(nextLevel + payload.deltaLevel));
    }

    let nextXp = Number(existing?.xp ?? 50);
    if (typeof payload?.xp === 'number' && !Number.isNaN(payload.xp)) {
      nextXp = Math.max(0, Math.floor(payload.xp));
    } else if (typeof payload?.deltaXp === 'number' && !Number.isNaN(payload.deltaXp)) {
      nextXp = Math.max(0, Math.floor(nextXp + payload.deltaXp));
    }

    const rawRoleInput =
      typeof payload?.roles === 'string' && payload.roles.trim()
        ? payload.roles.trim()
        : typeof payload?.tags === 'string' && payload.tags.trim()
          ? payload.tags.trim()
          : '';

    const existingRewards = parseRewardsArray(existing?.rewards);
    const nextRewardsArr = Array.isArray(payload?.rewards)
      ? payload.rewards.map((x) => String(x).trim()).filter(Boolean)
      : existingRewards;
    const nextRewardsJson = JSON.stringify(nextRewardsArr.length ? nextRewardsArr : ['early-rider']);

    await db
      .prepare(
        `UPDATE users
         SET tokens = COALESCE(?, tokens), roles = COALESCE(?, roles), tags = COALESCE(?, tags),
             level = COALESCE(?, level), xp = COALESCE(?, xp), rewards = COALESCE(?, rewards)
         WHERE telegram_id = ?`
      )
      .bind(
        typeof payload?.tokens === 'number' || typeof payload?.deltaTokens === 'number' ? nextTokens : null,
        rawRoleInput || null,
        rawRoleInput || null,
        typeof payload?.level === 'number' || typeof payload?.deltaLevel === 'number' ? nextLevel : null,
        typeof payload?.xp === 'number' || typeof payload?.deltaXp === 'number' ? nextXp : null,
        Array.isArray(payload?.rewards) ? nextRewardsJson : null,
        targetId,
      )
      .run();

    // Log JET transaction if tokens changed
    const prevTokens = Number(existing?.tokens ?? 100);
    const deltaTokens = nextTokens - prevTokens;
    if (deltaTokens !== 0) {
      const reason = String(payload?.reason || 'Адмінська правка');
      await insertJetTransaction(db, targetId, deltaTokens, reason);
    }

    const updatedProfile = await readProgressProfile(db, targetId);
    if (updatedProfile) MEMORY_USERS.set(targetId, updatedProfile);
    return updatedProfile;
  }

  return null;
}

async function getMaintenanceState(env) {
  const db = getD1(env);
  if (db) {
    try {
      await ensureD1Schema(db);
      const row = await db
        .prepare(`SELECT value FROM app_settings WHERE key = 'maintenance_mode'`)
        .first();
      if (row && typeof row.value === 'string') {
        MEMORY_MAINTENANCE = row.value === '1' || row.value === 'true';
        return MEMORY_MAINTENANCE;
      }
    } catch {}
  }
  return MEMORY_MAINTENANCE;
}

async function setMaintenanceState(env, enabled) {
  MEMORY_MAINTENANCE = Boolean(enabled);
  const db = getD1(env);
  if (db) {
    try {
      await ensureD1Schema(db);
      await db
        .prepare(
          `INSERT INTO app_settings (key, value) VALUES ('maintenance_mode', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`
        )
        .bind(enabled ? '1' : '0')
        .run();
    } catch {}
  }
  return MEMORY_MAINTENANCE;
}

async function getBotMaintenanceState(env) {
  const db = getD1(env);
  if (!db) return false;
  try {
    // A stalled D1 binding must never leave /start unanswered.
    let timer;
    const row = await Promise.race([
      db.prepare("SELECT value FROM app_settings WHERE key='bot_maintenance_mode'").first(),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 350); }),
    ]).finally(() => clearTimeout(timer));
    return row?.value === '1';
  } catch {
    return false;
  }
}

async function setBotMaintenanceState(env, enabled) {
  const db = getD1(env);
  if (!db) throw new Error('bot-maintenance-db-unavailable');
  await db.prepare(`INSERT INTO app_settings(key,value) VALUES('bot_maintenance_mode',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(enabled ? '1' : '0').run();
  return enabled;
}

async function sendTelegramMessage(token, chatId, text, extra = {}) {
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      ...extra,
    }),
  });
}

async function sendToOrdersGroup(token, method, buildBodyFn, groupId) {
  const apiUrl = `https://api.telegram.org/bot${token}/${method}`;
  let response = await fetch(apiUrl, {
    method: 'POST',
    ...buildBodyFn(groupId),
  });

  if (!response.ok) {
    try {
      const errData = await response.clone().json();
      const migratedChatId = errData?.parameters?.migrate_to_chat_id;
      if (migratedChatId) {
        response = await fetch(apiUrl, {
          method: 'POST',
          ...buildBodyFn(String(migratedChatId)),
        });
      }
    } catch {}
  }

  return response;
}


const ORDER_KEY_PATTERN = /^[0-9a-f]{32}$/;
const D1_RECEIPT_LIMIT = 1_900_000;
const ORDER_WINDOW_MS = 10 * 60_000;

function receiptMatchesType(bytes, type) {
  const header = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 32));
  const ascii = (offset, length) => String.fromCharCode(...header.subarray(offset, offset + length));
  switch (type) {
    case 'image/png': return header.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte);
    case 'image/jpeg': return header[0] === 255 && header[1] === 216 && header[2] === 255;
    case 'image/webp': return ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
    case 'image/gif': return ['GIF87a', 'GIF89a'].includes(ascii(0, 6));
    case 'image/avif': return ascii(4, 4) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 4));
    case 'image/heic':
    case 'image/heif': return ascii(4, 4) === 'ftyp' && ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(ascii(8, 4));
    default: return false;
  }
}

async function orderIpHash(request, env) {
  const ip = request.headers.get('CF-Connecting-IP');
  const secret = env.ORDER_IP_HASH_SECRET || env.BOT_TOKEN;
  if (!ip || !secret) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(env.ORDER_IP_HASH_SECRET ? ip : 'shop-order-ip:' + ip));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function escapeOrderHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function orderCaption(orderId, customerId, telegramId, order) {
  const escape = escapeOrderHtml;
  return [
    `📦 <b>Нове замовлення #${orderId}</b>`,
    `Товар: ${escape(order.productTitle)}`,
    ...(order.color ? [`Колір: ${escape(order.color)}`] : []),
    ...(order.size ? [`Розмір: ${escape(order.size)}`] : []),
    `Кількість: ${escape(order.qty)} | Сума: ${escape(order.totalAmount)} грн`,
    '',
    '<b>👤 ІНФОРМАЦІЯ ПРО КЛІЄНТА:</b>',
    `• Ім’я: ${escape(order.fullName)}`,
    `• Телефон: ${escape(order.phone)}`,
    `• Доставка: ${escape(order.npBranch)}`,
    telegramId
      ? `• Telegram ID: <code>${telegramId}</code>`
      : `• Внутрішній ID клієнта: <code>${customerId}</code>`,
  ].join('\n');
}

async function notifyShopOrder(token, orderId, details, receipt, groupId) {
  if (!/^-?\d+$/.test(String(groupId || ''))) return { status: 'failed', messageId: null, chatId: null, fileId: null };
  const { appendOrderShipmentStatus, orderShipmentMarkup } = await import('./order-fulfillment.mjs');
  const caption = appendOrderShipmentStatus(details);
  const keyboard = orderShipmentMarkup(orderId);
  const methods = receipt ? ['sendPhoto', 'sendDocument', 'sendMessage'] : ['sendMessage'];
  for (const method of methods) {
    try {
      const response = await sendToOrdersGroup(token, method, (chatId) => {
        if (method === 'sendMessage') {
          return {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: receipt ? '⚠️ Вкладення не доставлено до Telegram. Перевірте запис у D1.\n\n' + caption : caption,
              parse_mode: 'HTML',
              reply_markup: keyboard,
              link_preview_options: { is_disabled: true },
            }),
          };
        }
        const form = new FormData();
        form.set('chat_id', chatId);
        form.set('caption', caption);
        form.set('parse_mode', 'HTML');
        form.set('reply_markup', JSON.stringify(keyboard));
        form.set(method === 'sendPhoto' ? 'photo' : 'document', receipt, receipt.name || 'receipt');
        return { body: form };
      }, groupId);
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok) {
        return {
          status: receipt && method === 'sendMessage' ? 'message_only' : 'sent',
          messageId: result.result?.message_id ?? null,
          chatId: result.result?.chat?.id != null ? String(result.result.chat.id) : null,
          fileId: result.result?.document?.file_id ?? result.result?.photo?.at(-1)?.file_id ?? null,
        };
      }
    } catch (error) {
      console.warn('order-notification-attempt-failed', { method, reason: String(error) });
      // Try the next delivery method without exposing Telegram tokens.
    }
  }
  return { status: 'failed', messageId: null, chatId: null, fileId: null };
}

async function handleShopOrder(request, env, token) {
  // Maintenance must also block direct API calls, including orders from an already open Mini App.
  if (await getMaintenanceState(env)) {
    return shopResponse({ ok: false, error: 'maintenance', message: 'У магазині тривають технічні роботи. Спробуйте пізніше.' }, 503);
  }
  const db = getD1(env);
  if (!db) {
    console.error('Order storage unavailable: D1 binding DB missing');
    return shopResponse({ ok: false, error: 'order-storage-unavailable' }, 503);
  }

  let payload;
  const bodyLimit = D1_RECEIPT_LIMIT + (PREMIUM_PLATE ? 1_000_000 : 128_000);
  const tooLarge = () => shopResponse({ ok: false, error: 'invalid-receipt', maxBytes: D1_RECEIPT_LIMIT }, 413);
  if (Number(request.headers.get('Content-Length')) > bodyLimit) return tooLarge();
  let length = 0;
  try {
    const bounded = request.body?.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        length += chunk.byteLength;
        if (length > bodyLimit) controller.error(new RangeError('Order body too large'));
        else controller.enqueue(chunk);
      },
    }));
    const body = new Response(bounded, { headers: request.headers });
    payload = request.headers.get('content-type')?.includes('application/json') ? await body.json() : await body.formData();
  } catch {
    if (length > bodyLimit) return tooLarge();
    return shopResponse({ ok: false, error: 'invalid-order-request' }, 400);
  }
  const read = (key) => payload instanceof FormData ? payload.get(key) : payload?.[key];
  const telegramUser = await verifyShopLaunch(read('initData'), token);
  const telegramId = OWNER_PREVIEW && read('productId') === 'premium-cart'
    ? await readProfileSession(request, 'owner-preview:' + token, PREVIEW_SESSION)
    : telegramUser ? String(telegramUser.id) : await readProfileSession(request, token);
  const text = (key, max) => String(read(key) ?? '').trim().slice(0, max);
  // An optional contact can help fulfilment but cannot prevent recording a paid order.
  const handle = text('tgUser', 34).replace(/^@/, '');
  const username = /^[A-Za-z0-9_]{5,32}$/.test(handle) ? '@' + handle : '';
  const order = {
    productTitle: text('productTitle', 100) || 'Alexov Shop',
    color: text('color', 40), size: text('size', 24), qty: '1',
    price: text('price', 24), totalAmount: text('totalAmount', 24) || text('price', 24),
    fullName: text('fullName', 90), phone: text('phone', 40), npBranch: text('npBranch', 140),
  };
  const productId = text('productId', 65);
  const receipt = [read('receipt'), read('screenshot')]
    .find((attachment) => attachment instanceof File && attachment.size) ?? null;
  if (!productId || !order.fullName || !order.phone || !order.npBranch || !receipt) {
    return shopResponse({ ok: false, error: 'incomplete-order' }, 400);
  }
  const nameParts = order.fullName.split(/\s+/);
  const phoneDigits = order.phone.replace(/\D/g, '');
  if (nameParts.length < 2 || nameParts.some(part => !/^[\p{L}][\p{L}\p{M}'’.-]*$/u.test(part))
      || phoneDigits.length < 10 || phoneDigits.length > 15 || order.npBranch.length < 5) {
    return shopResponse({ ok: false, error: 'invalid-customer-details' }, 400);
  }
  if (!receipt.type.startsWith('image/') || receipt.size > D1_RECEIPT_LIMIT) {
    return shopResponse({ ok: false, error: 'invalid-receipt', maxBytes: D1_RECEIPT_LIMIT }, 413);
  }
  const receiptData = await receipt.arrayBuffer();
  if (!receiptMatchesType(receiptData, receipt.type)) {
    return shopResponse({ ok: false, error: 'invalid-receipt' }, 415);
  }
  const pendingPrints = [];
  if (PREMIUM_PLATE && productId === 'premium-cart') {
    if (OWNER_PREVIEW && telegramId !== ADMIN_TELEGRAM_ID) return shopResponse({error:'owner-required'},403);
    let lines;
    try { lines = JSON.parse(read('cart')); } catch { return shopResponse({error:'invalid-cart'},400); }
    if (!Array.isArray(lines) || !lines.length || lines.length > 12) return shopResponse({error:'invalid-cart'},400);
    const items = [];
    for (const line of lines) {
      if (!line || !Number.isSafeInteger(line.qty) || line.qty < 1) return shopResponse({error:'invalid-quantity'},400);
      if (line.id === 'custom-plate' || line.id === 'storm-custom-plate') {
        const storm=line.id === 'storm-custom-plate';
        if (storm) {
          const row = await db.prepare('SELECT details,hidden FROM products WHERE id=?').bind(STORM_PREVIEW_PRODUCT).first();
          const ready = row && JSON.parse(row.details);
          if (!ready || catalogHidden(row) || !ready.inStock) return shopResponse({error:'catalog-changed'},409);
        }
        const c = line.config;
        const ranges = { x:[4,96], y:[23,85], width:[50,500], height:[50,500], angle:[-180,180] };
        const layers = ['number','nick','mark'];
        if (!c || c.version !== 3 || typeof c.number !== 'string' || !/^\d{0,3}$/.test(c.number)
            || typeof c.nick !== 'string' || !/^[A-Za-z0-9 ]{0,24}$/.test(c.nick) || !PREMIUM_PLATE.fonts.includes(c.nickFont) || /[\u0000-\u001f]/.test(c.nick)
            || !(c.mark === '' || (PREMIUM_PLATE.stickers.includes(c.mark) && !['Z','D','TP'].includes(c.mark))) || !(c.number || c.nick.trim() || c.mark)
            || !Object.hasOwn(PREMIUM_PLATE.colors,c.base) || !Object.hasOwn(PREMIUM_PLATE.colors,c.ink) || c.base === c.ink
            || !PREMIUM_PLATE.fonts.includes(c.font) || !layers.every(layer=>Object.entries(ranges).every(([key,[min,max]])=>{
              const value=c.layout?.[layer]?.[key];return Number.isInteger(value) && value>=min && value<=max;
            }))) return shopResponse({error:'invalid-plate'},400);
        if(!platePrinter.validMask(c.printRows,storm)) return shopResponse({error:'reopen-plate-editor'},400);
        pendingPrints.push({...c,model:storm?'storm':'scooter'});
        const {number,nick,font,nickFont,base,ink,mark}=c;
        const layout=Object.fromEntries(layers.map(layer=>[layer,Object.fromEntries(Object.keys(ranges).map(key=>[key,c.layout[layer][key]]))]));
        items.push({id:line.id,qty:line.qty,config:{version:3,number,nick,font,nickFont,base,ink,mark,layout},title:(storm?'Кастомний щиток Storm · ':'Табличка · ')+[number,nick,font,base,ink,mark].filter(Boolean).join(' / '),price:PREMIUM_PLATE.basePrice});
      } else {
        if (typeof line.id !== 'string') return shopResponse({error:'invalid-cart'},400);
        const legacy = line.id === 'storm-ready-plate';
        const id = legacy ? STORM_PREVIEW_PRODUCT : line.id;
        const row = await db.prepare('SELECT '+PRODUCT_DETAILS_SQL+', hidden FROM products p WHERE id=?').bind(id).first();
        const p = row && JSON.parse(row.details);
        const color = p?.colorVariants?.find(v=>v.id===(legacy ? 'black' : line.color));
        if (!p || catalogHidden(row) || !p.inStock || p.buttonAction !== 'order' || !Number.isSafeInteger(p.price) || p.price <= 0 || (p.colorVariants?.length && !color)) return shopResponse({error:'catalog-changed'},409);
        items.push({id,qty:line.qty,title:[p.titleUk,color?.nameUk].filter(Boolean).join(' / '),color:color?.id || '',price:p.price});
      }
    }
    const total = items.reduce((sum,item)=>sum+item.qty*item.price,0);
    if (!Number.isSafeInteger(total) || total < 1) return shopResponse({error:'invalid-quantity'},400);
    if (Number(order.totalAmount)!==total) return shopResponse({error:'catalog-changed'},409);
    Object.assign(order,{items,productId,productTitle:items.map(i=>i.qty+' × '+i.title+' · '+i.price+' ₴').join('\n'),qty:String(items.reduce((sum,i)=>sum+i.qty,0)),totalAmount:String(total),price:String(total),color:'',size:''});
  } else if (productId) {
    const quantityText = String(read('qty') ?? '1').trim();
    const quantity = Number(quantityText);
    if (!/^\d+$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity < 1) {
      return shopResponse({ok:false, error:'invalid-quantity'},400);
    }
    try {
      const row = await db.prepare('SELECT ' + PRODUCT_DETAILS_SQL + ', hidden FROM products p WHERE id=?').bind(productId).first();
      const product = row && JSON.parse(row.details);
      const color = product?.colorVariants?.find(option => option.id === text('colorId', 65));
      if (!product || catalogHidden(row) || product.buttonAction !== 'order'
          || !Number.isSafeInteger(product.price) || product.price <= 0
          || (product.colorVariants?.length && !color)) {
        return shopResponse({ ok: false, error: 'catalog-changed' }, 409);
      }
      const total = product.price * quantity;
      if (!Number.isSafeInteger(total)) return shopResponse({ok:false, error:'invalid-quantity'},400);
      if (Number(order.totalAmount.replace(/[^\d]/g, '')) !== total) {
        return shopResponse({ok:false, error:'catalog-changed'},409);
      }
      order.productId = productId;
      order.productTitle = product.titleUk;
      order.color = color?.nameUk ?? '';
      order.qty = String(quantity);
      order.price = order.totalAmount = String(total);
    } catch (error) {
      return shopResponse({ ok: false, error: 'order-storage-unavailable' }, 503);
    }
  }
  const receiptMetadata = receipt ? JSON.stringify({
    name: receipt.name.slice(0, 255), type: receipt.type, size: receipt.size,
  }) : null;
  const browserKey = text('browserKey', 64);
  const submissionKey = text('submissionKey', 64);
  const browser = ORDER_KEY_PATTERN.test(browserKey) ? browserKey : crypto.randomUUID().replaceAll('-', '');
  const submission = ORDER_KEY_PATTERN.test(submissionKey) ? submissionKey : crypto.randomUUID().replaceAll('-', '');
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const recent = new Date(now - ORDER_WINDOW_MS).toISOString();
  let stored;

  try {
    const printWrites=[];
    if(pendingPrints.length){
      order.printKey=crypto.randomUUID();
      await db.prepare('CREATE TABLE IF NOT EXISTS owner_order_print_parts (job TEXT, design INTEGER, part INTEGER, data BLOB NOT NULL, sent INTEGER DEFAULT 0, PRIMARY KEY(job,design,part))').run();
      for(const [index,config] of pendingPrints.entries()){
        const bytes=new Uint8Array(await (await platePrinter.makePlate(config)).arrayBuffer());
        for(let at=0;at<bytes.length;at+=256000){
          printWrites.push(db.prepare(`INSERT INTO owner_order_print_parts(job,design,part,data)
            SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM shop_orders WHERE submission_key=? AND json_extract(order_details,'$.printKey')=?)`)
            .bind(order.printKey,index,at,bytes.slice(at,at+256000).buffer,submission,order.printKey));
        }
      }
    }
    const ipHash = await orderIpHash(request, env);
    const [, insert] = await db.batch([
      db.prepare(`INSERT INTO shop_order_customers (browser_key, created_at)
        SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM shop_order_customers WHERE browser_key = ?)
        AND (? IS NULL OR (SELECT COUNT(*) FROM shop_orders WHERE telegram_id = ? AND created_at >= ?) < 4)
        AND (? IS NULL OR (SELECT COUNT(*) FROM shop_orders WHERE ip_hash = ? AND created_at >= ?) < 12)`)
        .bind(browser, createdAt, browser, telegramId, telegramId, recent, ipHash, ipHash, recent),
      db.prepare(`INSERT INTO shop_orders (
          customer_id, submission_key, provided_username, order_details, telegram_id,
          receipt_data, receipt_metadata, created_at, ip_hash, previous_orders
        )
        SELECT customer.id, ?, ?, ?, ?, ?, ?, ?, ?,
          (SELECT COUNT(*) FROM shop_orders WHERE customer_id = customer.id)
        FROM shop_order_customers customer WHERE customer.browser_key = ?
        AND NOT EXISTS (
          SELECT 1 FROM shop_orders WHERE customer_id = customer.id AND submission_key = ?
        )
        AND (SELECT COUNT(*) FROM shop_orders WHERE customer_id = customer.id AND created_at >= ?) < 4
        AND (? IS NULL OR (SELECT COUNT(*) FROM shop_orders WHERE telegram_id = ? AND created_at >= ?) < 4)
        AND (? IS NULL OR (SELECT COUNT(*) FROM shop_orders WHERE ip_hash = ? AND created_at >= ?) < 12)
        RETURNING id, customer_id`)
        .bind(submission, username || null, JSON.stringify(order), telegramId, receiptData, receiptMetadata, createdAt, ipHash, browser, submission,
          recent, telegramId, telegramId, recent, ipHash, ipHash, recent),
      ...printWrites,
    ]);
    stored = insert.results?.[0];
    if (!stored) {
      const existing = await db.prepare(`SELECT orders.id, orders.delivery_status
        FROM shop_orders orders JOIN shop_order_customers customer ON customer.id = orders.customer_id
        WHERE customer.browser_key = ? AND orders.submission_key = ?`).bind(browser, submission).first();
      if (!existing) {
        return shopResponse({ ok: false, error: 'order-rate-limited', retryAfterSeconds: ORDER_WINDOW_MS / 1_000 }, 429);
      }
      return shopResponse({ ok: true, orderNumber: String(existing.id), deliveredToTelegram: existing.delivery_status === 'sent' });
    }
  } catch (error) {
    const reason = /no such table|no such column|has no column/i.test(String(error))
      ? 'order schema incomplete; check order migrations 0002–0004'
      : 'D1 write failed';
    console.error('Order storage unavailable: ' + reason);
    return shopResponse({ ok: false, error: 'order-storage-unavailable' }, 503);
  }

  const caption = orderCaption(stored.id, stored.customer_id, telegramId, order);
  const delivery = await notifyShopOrder(token, stored.id, caption, receipt, ORDERS_GROUP_ID);
  if (order.printKey && delivery.status === 'sent') {
    try {
      const { sendOrderPrints } = await import('./order-retry.mjs');
      await sendOrderPrints(db, token, stored.id, order);
    } catch { delivery.status = 'failed'; }
  }
  try {
    await db.prepare(`UPDATE shop_orders
      SET delivery_status = ?, telegram_message_id = ?, telegram_chat_id = ?, telegram_file_id = ?
      WHERE id = ?`).bind(delivery.status, delivery.messageId, delivery.chatId, delivery.fileId, stored.id).run();
  } catch {
    // The order has already been stored. Do not ask the buyer to create a second order.
  }
  return shopResponse({ ok: true, orderNumber: String(stored.id), deliveredToTelegram: delivery.status === 'sent' });
}


async function economyIdentity(request, token, body = {}) {
 const user = await verifyShopLaunch(body.initData || request.headers.get('X-Telegram-Init-Data'), token);
 return user ? String(user.id) : await readProfileSession(request, token);
}
async function handleJetActivity(request, env, token) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return shopResponse({ ok: false, error: 'origin-mismatch' }, 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return shopResponse({ ok: false, error: 'invalid-json' }, 400);
  const id = await economyIdentity(request, token, body);
  if (!id || (body.userId && String(body.userId) !== id)) return shopResponse({ ok: false, error: 'telegram-auth' }, 401);
  const db = getD1(env);
  if (!db) return shopResponse({ ok: false, error: 'activity-unavailable' }, 503);

  const now = Date.now();
  const seconds = Math.floor(now / 1000);
  const day = Math.floor(seconds / 86400);
  const hourlySlot = "MAX(jet_hourly_at, COALESCE(unixepoch(activity_rewarded_at), 0))";
  let change = null;
  if (url.pathname === '/api/jet/activity-reward') {
    change = await db.prepare(`UPDATE users SET jet_hourly_at = ?
      WHERE telegram_id = ? AND ${hourlySlot} <= ? RETURNING 50 AS credited`)
      .bind(seconds, id, seconds - 3600).first();
  } else if (url.pathname === '/api/jet/tap') {
    const count = body.count === undefined ? 1 : body.count;
    if (!Number.isInteger(count) || count < 1 || count > 5) {
      return shopResponse({ ok: false, error: 'invalid-tap-count' }, 400);
    }
    // Limit both the burst and the daily total inside one atomic D1 UPDATE.
    const accepted = `MIN(?4, 5, MAX(0, CAST((?1 - jet_tap_last_ms) / 250 AS INTEGER)),
      CASE WHEN jet_tap_day = ?2 THEN MAX(0, 1200 - jet_tap_day_count) ELSE 1200 END)`;
    change = await db.prepare(`UPDATE users SET
      jet_tap_units = jet_tap_units + 10 * (${accepted}), jet_tap_last_ms = ?1,
      jet_tap_day_count = CASE WHEN jet_tap_day = ?2 THEN jet_tap_day_count ELSE 0 END + (${accepted}),
      jet_tap_day = ?2
      WHERE telegram_id = ?3 AND ?1 - jet_tap_last_ms >= 250
        AND (jet_tap_day != ?2 OR jet_tap_day_count < 1200)
      RETURNING 1 AS tapped`).bind(now, day, id, count).first();
    if (!change) return shopResponse({ok:false,error:'tap-limit'},429);
  } else if (url.pathname === '/api/jet/exchange') {
    change = await db.prepare(`UPDATE users
      SET jet_tap_exchanged = jet_tap_exchanged + jet_tap_units / 100, jet_tap_units = jet_tap_units % 100
      WHERE telegram_id = ? AND jet_tap_units >= 100 RETURNING 1 AS exchanged`).bind(id).first();
  }

  const state = await db.prepare(`SELECT tokens, jet_tap_units AS jetiki,
    MAX(0, ${hourlySlot} + 3600 - ?1) AS nextRewardIn
    FROM users WHERE telegram_id = ?2`).bind(seconds, id).first();
  if (!state) return shopResponse({ ok: false, error: 'profile-not-found' }, 404);
  return shopResponse({ ok: true, ...state, rewardAmount: 50, ...change });
}

async function handleRoleEconomy(request, env, token) {
 const db = getD1(env);
 if (!db) return shopResponse({ok:false,error:'storage-unavailable'},503);
 const url = new URL(request.url);
 if (url.pathname === '/api/shop/roles' && request.method === 'GET') {
  const {results} = await db.prepare('SELECT * FROM shop_roles ORDER BY price,id').all();
  return shopResponse({ok:true,roles:results});
 }
 const opening = url.pathname === '/api/shop/open';
 const buying = url.pathname === '/api/shop/buy-role';
 const equipping = url.pathname === '/api/shop/active-role';
 const writes = buying || opening || equipping;
 if (request.method !== (writes ? 'POST' : 'GET')) return shopResponse({ok:false,error:'method-not-allowed'},405);
 if (writes && request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) return shopResponse({ok:false,error:'origin-mismatch'},403);
 const body = writes ? await request.json().catch(()=>null) : {};
 if (!body) return shopResponse({ok:false,error:'invalid-json'},400);
 const id = await economyIdentity(request,token,body);
 if (!id) return shopResponse({ok:false,error:'telegram-auth'},401);
 const requested = body.telegram_id ?? url.searchParams.get('telegram_id');
 if (requested && String(requested)!==id) return shopResponse({ok:false,error:'identity-mismatch'},403);
 if (!await db.prepare('SELECT 1 FROM users WHERE telegram_id=?').bind(id).first()) return shopResponse({ok:false,error:'profile-not-found'},404);
 if (opening) {
  await db.prepare("INSERT OR IGNORE INTO web_achievement_events(telegram_id,event) VALUES(?,'explorer')").bind(id).run();
  return shopResponse({ok:true});
 }
 if (equipping) {
  const roleId = body.role_id;
  if (roleId !== null && (typeof roleId !== 'string' || !roleId || roleId.length > 80)) {
   return shopResponse({ok:false,error:'invalid-role'},400);
  }
  const updated = await db.prepare(`UPDATE users SET active_role_id = ?
    WHERE telegram_id = ? AND (? IS NULL OR EXISTS (
      SELECT 1 FROM user_roles WHERE telegram_id = users.telegram_id AND role_id = ?
    )) RETURNING active_role_id`).bind(roleId,id,roleId,roleId).first();
  if (!updated) return shopResponse({ok:false,error:'role-not-owned'},403);
  return shopResponse({ok:true,profile:await readProgressProfile(db,id)});
 }
 if (buying) {
  if(typeof body.role_id!=='string' || body.role_id.length>80) return shopResponse({ok:false,error:'invalid-role'},400);
  if(!await db.prepare('SELECT 1 FROM shop_roles WHERE id=?').bind(body.role_id).first()) return shopResponse({ok:false,error:'role-not-found'},404);
  try {
   // One SQLite statement and its triggers form one atomic transaction.
   await db.prepare('INSERT INTO user_roles(telegram_id,role_id) VALUES(?,?)').bind(id,body.role_id).run();
  } catch(error) {
   if(await db.prepare('SELECT 1 FROM user_roles WHERE telegram_id=? AND role_id=?').bind(id,body.role_id).first()) return shopResponse({ok:false,error:'already-owned'},409);
   if(String(error).includes('insufficient-funds')) return shopResponse({ok:false,error:'insufficient-funds'},409);
   throw error;
  }
 }
 const user=await db.prepare('SELECT * FROM users WHERE telegram_id=?').bind(id).first();
 const {results:roles}=await db.prepare('SELECT r.*,u.purchased_at FROM user_roles u JOIN shop_roles r ON r.id=u.role_id WHERE u.telegram_id=? ORDER BY r.price').bind(id).all();
 const {results:transactions}=await db.prepare('SELECT id,amount,type,description,created_at FROM transactions WHERE telegram_id=? ORDER BY id DESC LIMIT 50').bind(id).all();
 const {results:achievements} = await db.prepare(ROLE_ACHIEVEMENTS_SQL).bind(id).all();
 return shopResponse({ok:true,telegram_id:user.telegram_id,username:user.username,balance:user.tokens,
   active_role_id:user.active_role_id ?? null,roles,transactions,roleAchievements: achievements.map(row => row.achievement_id)});
}

const CATALOG_STATUSES = {
  in_stock: ['В наявності', 'In stock'],
  out_of_stock: ['Немає в наявності', 'Out of stock'],
  coming_soon: ['Скоро у продажу', 'Coming soon'],
};
const STORM_PREVIEW_PRODUCT = 'storm2500-preview';
const catalogHidden = row => Boolean(row.hidden);
const CATALOG_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PRODUCT_DETAILS_SQL = `json_set(p.details, '$.colorVariants', json((
  SELECT json_group_array(json(v.details) ORDER BY v.position)
  FROM product_variants v WHERE v.product_id=p.id
))) AS details`;
const PHOTO_PATH = /^\/api\/catalog\/photos\/([a-f0-9-]{36})$/;

async function saveCatalogProduct(request, db) {
  if (Number(request.headers.get('Content-Length')) > 19_000_000) {
    return shopResponse({ error: 'upload-too-large' }, 413);
  }
  const form = await request.formData().catch(() => null);
  const raw = form?.get('product');
  if (typeof raw !== 'string' || raw.length > 24_000) return shopResponse({ error: 'invalid-product' }, 400);
  const input = JSON.parse(raw);
  const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const id = clean(input?.id, 65);
  const titleUk = clean(input?.titleUk, 100);
  const statusType = input?.statusType;
  const price = input?.price;
  const variants = input?.colorVariants;
  const inStock = statusType === 'in_stock';
  if (!CATALOG_ID.test(id) || !titleUk || !Object.hasOwn(CATALOG_STATUSES, statusType)
      || (price === null ? inStock : !Number.isSafeInteger(price) || price < 1 || price > 1_000_000)
      || !Array.isArray(variants) || variants.length > 8) {
    return shopResponse({ error: 'invalid-product' }, 400);
  }
  const uploads = new Map();
  const owned = await db.prepare('SELECT id FROM catalog_photos WHERE product_id=?').bind(id).all();
  const ownIds = new Set(owned.results.map(photo => photo.id));
  async function gallery(sources, optional = false) {
    if (!Array.isArray(sources) || sources.length > 6 || (!optional && !sources.length)) throw new RangeError('invalid-gallery');
    const urls = [];
    for (const source of sources) {
      if (typeof source !== 'string' || source.length > 500) throw new RangeError('invalid-photo');
      if (source.startsWith('upload:')) {
        if (!uploads.has(source)) {
          const file = form.get(source);
          if (!(file instanceof File) || !file.size || file.size > 1_500_000 || uploads.size >= 12) {
            throw new RangeError('invalid-photo-size');
          }
          const content = await file.arrayBuffer();
          const b = new Uint8Array(content);
          const decoder = new TextDecoder();
          const mime = b[0] === 255 && b[1] === 216 && b[2] === 255 ? 'image/jpeg'
            : [137,80,78,71,13,10,26,10].every((byte, index) => b[index] === byte) ? 'image/png'
            : decoder.decode(b.slice(0, 4)) === 'RIFF' && decoder.decode(b.slice(8,12)) === 'WEBP' ? 'image/webp' : '';
          if (!mime) throw new RangeError('invalid-photo-type');
          const photoId = crypto.randomUUID();
          uploads.set(source, { id: photoId, mime, content });
        }
        urls.push('/api/catalog/photos/' + uploads.get(source).id);
        continue;
      }
      const photoId = source.match(PHOTO_PATH)?.[1];
      const localImage = /^\/(?!\/)[\w .%/()-]+\.(png|jpe?g|webp)$/i.test(source) && !source.includes('..') && !source.startsWith('/api/');
      if (!localImage && !(photoId && ownIds.has(photoId))) {
        throw new RangeError('invalid-photo');
      }
      urls.push(source);
    }
    return urls;
  }
  const photos = await gallery(input.gallery, variants.length > 0);
  const colorVariants = [];
  for (const variant of variants) {
    const variantId = clean(variant?.id, 65);
    const nameUk = clean(variant?.nameUk, 40);
    const colorCode = clean(variant?.colorCode, 8);
    if (!CATALOG_ID.test(variantId) || !nameUk || !/^#[0-9a-f]{6}$/i.test(colorCode)
        || colorVariants.some(color => color.id === variantId)) throw new RangeError('invalid-color');
    const images = await gallery(variant.photos);
    colorVariants.push({ id: variantId, nameUk, nameEn: clean(variant.nameEn, 40) || nameUk, colorCode, photos: images, image: images[0] });
  }
  const [statusBadgeUk, statusBadgeEn] = CATALOG_STATUSES[statusType];
  const product = {
    id, title: titleUk, titleUk, titleEn: clean(input.titleEn, 100) || titleUk, managed: true,
    categoryUk: clean(input.categoryUk, 80), categoryEn: clean(input.categoryEn, 80),
    descriptionUk: clean(input.descriptionUk, 1200), descriptionEn: clean(input.descriptionEn, 1200),
    price, priceUah: price === null ? undefined : String(price), gallery: photos,
    image: photos[0] || colorVariants[0].image, colorVariants,
    statusType, inStock, statusBadgeUk, statusBadgeEn,
    buttonTextUk: inStock ? 'Замовити' : statusBadgeUk, buttonTextEn: inStock ? 'Order' : statusBadgeEn,
    buttonAction: inStock ? 'order' : 'disabled',
  };
  const hidden = input.hidden === true;
  const previous = await db.prepare('SELECT details,hidden FROM products WHERE id=?').bind(id).first();
  const previousStatus = previous ? JSON.parse(previous.details).statusType : null;
  const eligible = inStock && !hidden && (!previous || previousStatus === 'out_of_stock');
  if (input.notifyUsers === true && !eligible) return shopResponse({ error: 'broadcast-not-eligible' }, 409);
  const { colorVariants: colors, ...details } = product;
  const insert = 'INSERT INTO products(id,details,hidden) VALUES(?,?,?)';
  const productWrite = input.create === true ? insert : insert
    + ' ON CONFLICT(id) DO UPDATE SET details=excluded.details,hidden=excluded.hidden';
  await db.batch([
    db.prepare(productWrite).bind(id, JSON.stringify(details), Number(hidden)),
    db.prepare('DELETE FROM product_variants WHERE product_id=?').bind(id),
    ...colors.map((color, position) => db.prepare('INSERT INTO product_variants(product_id,id,position,details) VALUES(?,?,?,?)')
      .bind(id, color.id, position, JSON.stringify(color))),
    ...[...uploads.values()].map(photo => db.prepare('INSERT INTO catalog_photos(id,product_id,mime,content) VALUES(?,?,?,?)')
      .bind(photo.id, id, photo.mime, photo.content)),
  ]);
  const broadcastId = input.notifyUsers === true
    ? await queueProductBroadcast(db, product, previous ? 'restock' : 'new') : null;
  return shopResponse({ product: { ...product, hidden }, broadcastId });
}

async function changeCatalogStatus(request, db) {
  const input = await request.json();
  const { id, statusType } = input ?? {};
  if (typeof id !== 'string' || !CATALOG_ID.test(id) || !Object.hasOwn(CATALOG_STATUSES, statusType)) {
    return shopResponse({ error: 'invalid-status' }, 400);
  }
  const inStock = statusType === 'in_stock';
  const before = await db.prepare('SELECT details,hidden FROM products WHERE id=?').bind(id).first();
  if (input?.notifyUsers === true && (!before || Number(before.hidden) || !inStock
    || JSON.parse(before.details).statusType !== 'out_of_stock')) {
    return shopResponse({ error: 'broadcast-not-eligible' }, 409);
  }
  const [labelUk, labelEn] = CATALOG_STATUSES[statusType];
  const result = await db.prepare(`UPDATE products SET details = json_set(details,
    '$.statusType', ?, '$.statusBadgeUk', ?, '$.statusBadgeEn', ?, '$.inStock', json(?),
    '$.buttonAction', ?, '$.buttonTextUk', ?, '$.buttonTextEn', ?, '$.managed', json('true'),
    '$.price', coalesce(json_extract(details,'$.price'),
      CASE WHEN ? THEN CAST(replace(json_extract(details,'$.priceUah'),' ','') AS INTEGER) END))
    WHERE id = ? AND (? = 0 OR coalesce(json_extract(details,'$.price'),
      CAST(replace(json_extract(details,'$.priceUah'),' ','') AS INTEGER)) > 0)
    RETURNING id`)
    .bind(statusType, labelUk, labelEn, String(inStock), inStock ? 'order' : 'disabled',
      inStock ? 'Замовити' : labelUk, inStock ? 'Order' : labelEn, Number(inStock), id, Number(inStock)).first();
  if (!result) {
    const exists = await db.prepare('SELECT id FROM products WHERE id=?').bind(id).first();
    return shopResponse({ error: exists ? 'price-required' : 'product-not-found' }, exists ? 409 : 404);
  }
  const row = await db.prepare('SELECT ' + PRODUCT_DETAILS_SQL + ',hidden FROM products p WHERE id=?').bind(id).first();
  const product = JSON.parse(row.details);
  const broadcastId = input?.notifyUsers === true
    ? await queueProductBroadcast(db, product, 'restock') : null;
  return shopResponse({ product: { ...product, hidden: catalogHidden(row) }, broadcastId });
}

async function deleteCatalogProduct(request, db) {
  const input = await request.json().catch(() => null);
  if (typeof input?.id !== 'string' || !CATALOG_ID.test(input.id) || input.confirmId !== input.id) {
    return shopResponse({ error: 'invalid-product' }, 400);
  }
  const { id } = input;
  if (!await db.prepare('SELECT 1 FROM products WHERE id=?').bind(id).first()) {
    return shopResponse({ error: 'product-not-found' }, 404);
  }
  await db.batch([
    db.prepare('DELETE FROM catalog_photos WHERE product_id=?').bind(id),
    db.prepare('DELETE FROM product_variants WHERE product_id=?').bind(id),
    db.prepare('DELETE FROM products WHERE id=?').bind(id),
  ]);
  return shopResponse({ ok: true, deletedId: id });
}

const CATALOG_ADMIN_PATHS = ['/api/admin/products', '/api/catalog/admin'];

async function handleCatalog(request, env, pathname) {
  const subscribers = pathname === '/api/catalog/subscribers';
  const admin = CATALOG_ADMIN_PATHS.includes(pathname) || (subscribers && request.method === 'PUT');
  let catalogUserId = null;
  if (admin) {
    const secret = env?.BOT_TOKEN;
    const user = secret
      ? await verifyShopLaunch(request.headers.get('X-Telegram-Init-Data'), secret)
      : null;
    catalogUserId = user ? String(user.id) : secret
      ? await readProfileSession(request, secret) : null;
    if ((catalogUserId !== ADMIN_TELEGRAM_ID && !(CATALOG_ADMIN_PATHS.includes(pathname) && catalogUserId === CATALOG_MANAGER_TELEGRAM_ID))
        || (request.method !== 'GET' && request.headers.get('Origin') !== new URL(request.url).origin)) {
      return shopResponse({ error: 'forbidden' }, 403);
    }
  }
  const db = getD1(env);
  if (subscribers && request.method === 'GET') {
    return shopResponse(await readManualSubscribers(db, env));
  }
  if (!db) return shopResponse({ error: 'catalog-unavailable' }, 503);
  try {
    if (subscribers && request.method === 'PUT') {
      const data = await request.json().catch(() => null);
      if (!Number.isSafeInteger(data?.count) || data.count < 0) {
        return shopResponse({error: 'invalid-count'}, 400);
      }
      return shopResponse(await saveManualSubscribers(db, data.count));
    }
    if (admin && request.method === 'PUT') return await saveCatalogProduct(request, db);
    if (admin && request.method === 'PATCH') return await changeCatalogStatus(request, db);
    if (admin && request.method === 'DELETE') return await deleteCatalogProduct(request, db);
    if (request.method !== 'GET') return shopResponse({ error: 'method-not-allowed' }, 405);
    if (pathname.startsWith('/api/catalog/broadcast/')) {
      const jobId = pathname.slice('/api/catalog/broadcast/'.length);
      if (!/^\d{1,16}$/.test(jobId)) return shopResponse({ error: 'invalid-broadcast' }, 400);
      const row = await db.prepare(`SELECT p.id FROM product_broadcasts b
        JOIN products p ON p.id=b.product_id WHERE b.id=? AND p.hidden=0`).bind(jobId).first();
      return row ? shopResponse({ productId: row.id }) : shopResponse({ error: 'product-not-found' }, 404);
    }
    if (pathname.startsWith('/api/catalog/photos/')) {
      const photo = await db.prepare(
        `SELECT mime,content FROM catalog_photos f JOIN products p ON p.id=f.product_id
        WHERE f.id=? AND p.hidden=0 AND (
          EXISTS (SELECT 1 FROM json_tree(p.details) WHERE value=?)
          OR EXISTS (SELECT 1 FROM product_variants v, json_tree(v.details) j WHERE v.product_id=p.id AND j.value=?)
        )`
      ).bind(pathname.match(PHOTO_PATH)?.[1] ?? '', pathname, pathname).first();
      return photo ? new Response(new Uint8Array(photo.content), { headers: {
        'Content-Type': photo.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      } }) : new Response(null, { status: 404 });
    }
    // The three original cards have a curated order. Every later insert goes
    // above them, newest first; editing a card does not change its position.
    const { results } = await db.prepare(
      'SELECT ' + PRODUCT_DETAILS_SQL + ',hidden FROM products p' + (admin ? '' : ' WHERE hidden=0')
      + ` ORDER BY CASE WHEN p.id IN ('scooter-shield-vst','zip-hoodie','stickerpack') THEN 1 ELSE 0 END,
        CASE p.id WHEN 'scooter-shield-vst' THEN 0 WHEN 'zip-hoodie' THEN 1 WHEN 'stickerpack' THEN 2 ELSE 3 END,
        p.rowid DESC`
    ).all();
    const products = results.map(row => {
      const product = JSON.parse(row.details);
      return admin ? { ...product, hidden: catalogHidden(row) } : product;
    });
    if (!admin && OWNER_PREVIEW_PRODUCT && !products.some(product => product.id === OWNER_PREVIEW_PRODUCT.id)) {
      const legacy = products.findIndex(product => ['scooter-shield-vst', 'zip-hoodie', 'stickerpack'].includes(product.id));
      products.splice(legacy < 0 ? products.length : legacy, 0, OWNER_PREVIEW_PRODUCT);
    }
    return shopResponse({
      ...(admin ? { isAdmin: true, telegram_id: catalogUserId } : {}),
      products,
    });
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed: products.id')) return shopResponse({ error: 'product-exists' }, 409);
    if (error instanceof SyntaxError || error instanceof RangeError) return shopResponse({ error: error.message }, 400);
    return shopResponse({ error: 'catalog-unavailable' }, 503);
  }
}

const shopWorker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const token = env?.BOT_TOKEN;

    if (url.pathname === '/api/preview/mascot') {
      const headers = { 'Cache-Control': 'private, no-store' };
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
      const user = await verifyShopLaunch(request.headers.get('X-Telegram-Init-Data'), token);
      if (String(user?.id) !== ADMIN_TELEGRAM_ID || !OWNER_MASCOT_WEBP) {
        return new Response(null, { status: 404, headers });
      }
      const image = Uint8Array.from(atob(OWNER_MASCOT_WEBP), byte => byte.charCodeAt(0));
      return new Response(image, { headers: { ...headers, 'Content-Type': 'image/webp' } });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (['/api/catalog', '/api/catalog/subscribers', ...CATALOG_ADMIN_PATHS].includes(url.pathname)
        || url.pathname.startsWith('/api/catalog/photos/') || url.pathname.startsWith('/api/catalog/broadcast/')) {
      return handleCatalog(request, env, url.pathname);
    }

    if (['/api/shop/roles','/api/shop/buy-role','/api/user/profile','/api/shop/open','/api/shop/active-role'].includes(url.pathname)) {
      try { return await handleRoleEconomy(request,env,token); }
      catch { return shopResponse({ok:false,error:'economy-unavailable'},503); }
    }

    if (PUBLIC_HOLIDAY_FEATURES && url.pathname === '/api/profile/appearance') {
      const id = await readProfileSession(request, token);
      if (!id) return shopResponse({ ok: false, error: 'unauthorized' }, 401);
      try { return await handleOwnerProfileLab(request, env, id); }
      catch { return shopResponse({ ok: false, error: 'unavailable' }, 503); }
    }

    if (PUBLIC_HOLIDAY_FEATURES && url.pathname === '/api/december-roulette') {
      if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) {
        return shopResponse({ ok: false, error: 'forbidden' }, 403);
      }
      const id = await readProfileSession(request, token);
      if (!id) return shopResponse({ ok: false, error: 'unauthorized' }, 401);
      try { return await handleDecemberRoulette(request, env, id, false); }
      catch { return shopResponse({ ok: false, error: 'giveaway-unavailable' }, 503); }
    }

    // 0. Публічна перевірка статусу технічних робіт (/api/maintenance)
    if (url.pathname === '/api/maintenance' && request.method === 'GET') {
      const maintenanceMode = await getMaintenanceState(env);
      return new Response(JSON.stringify({ ok: true, maintenanceMode, adminId: ADMIN_TELEGRAM_ID }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    if (url.pathname === '/api/profile' && ['GET', 'POST'].includes(request.method)) {
      try {
        return await handleProfile(request, env, token);
      } catch (error) {
        console.error('Profile request failed:', error);
        return shopResponse({ ok: false, error: 'profile-unavailable' }, 503);
      }
    }

    if (url.pathname === '/api/terms' && request.method === 'POST') {
      try {
        return await recordTerms(request, env, token);
      } catch {
        return shopResponse({ ok: false, error: 'terms-storage-unavailable' }, 503);
      }
    }

    if (url.pathname === '/api/profile/shop' && request.method === 'POST') {
      try {
        return await handleProfileShop(request, env, token);
      } catch {
        return shopResponse({ ok: false, error: 'unavailable' }, 503);
      }
    }

    if (url.pathname === '/api/order' && request.method === 'POST') {
      return handleShopOrder(request, env, token);
    }

    // 2.5. JET транзакції (/api/jet/transactions)
    if (url.pathname === '/api/jet/transactions' && request.method === 'GET') {
      try {
        const telegramId = await economyIdentity(request, token);
        if (!telegramId || (url.searchParams.get('id') && url.searchParams.get('id') !== telegramId)) return shopResponse({ok:false,error:'telegram-auth'},401);
        if (!telegramId) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing id' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        const db = getD1(env);
        let transactions = [];
        if (db) {
          await ensureD1Schema(db);
          const res = await db
            .prepare(`SELECT * FROM jet_transactions WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 20`)
            .bind(telegramId)
            .all();
          transactions = res?.results || [];
        }
        return new Response(JSON.stringify({ ok: true, transactions }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: String(err) }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }
    }

    if (['/api/jet/heartbeat', '/api/jet/activity-reward', '/api/jet/tap', '/api/jet/exchange'].includes(url.pathname) && request.method === 'POST') {
      try {
        return await handleJetActivity(request, env, token);
      } catch {
        return shopResponse({ ok: false, error: 'activity-unavailable' }, 503);
      }
    }

    // 2.68. Таблиця лідерів за жетонами JET (/api/leaderboard)
    // СУВОРЕ ПРАВИЛО: виключаємо адмінів 5905168657 (засновник) та 7499154793 (Саша)
    if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
      try {
        const db = getD1(env);
        let leaderboard = [];
        if (db) {
          await ensureD1Schema(db);
          if (OWNER_PREVIEW || PUBLIC_HOLIDAY_FEATURES) await ensureProfileLabTable(db);
          const hundredStatus = await firstHundredStatusSQL(db);
          await syncAchievementXP(db, undefined, hundredStatus);
          const res = await db
            .prepare(
              `SELECT telegram_id, first_name, last_name, photo_url, tokens, roles, tags, level, xp, rewards, created_at, jet_peak,
                      active_role_id, CAST(MAX(0, julianday('now') - julianday(created_at)) AS INTEGER) AS days_in_project,
                      profile_frame_id, profile_frame_color, ${PUBLIC_ROLES_SQL}, ${SHOP_ROLES_SQL}, ${FOUNDER_STATUS_SQL}, ${hundredStatus}, ${WEB_REWARDS_SQL}
                      ${OWNER_PREVIEW || PUBLIC_HOLIDAY_FEATURES ? ', (SELECT equipped FROM owner_profile_lab WHERE telegram_id = users.telegram_id) AS preview_look' : ''}
               FROM users
               WHERE telegram_id NOT IN ('5905168657', '7499154793')
               ORDER BY tokens DESC, xp DESC, telegram_id ASC
               LIMIT 50`
            )
            .all();
          const rows = res?.results || [];
          leaderboard = rows.map(toPublicLeaderboardEntry);
          if (OWNER_PREVIEW || PUBLIC_HOLIDAY_FEATURES) {
            const looks = rows.map(row => readLabLook(row.preview_look));
            const roleIds = OWNER_PREVIEW ? [...new Set(looks.map(look => look.outfit.role).filter(Boolean))] : [];
            const previewRoles = roleIds.length ? (await db.prepare(`SELECT * FROM shop_roles WHERE id IN (${roleIds.map(() => '?').join(',')})`)
              .bind(...roleIds).all()).results : [];
            leaderboard.forEach((entry, index) => {
              const look = looks[index];
              if (!OWNER_PREVIEW) delete look.outfit.role;
              entry.previewLook = look;
              if (look.outfit.role !== undefined) entry.activeRole = previewRoles.find(role => role.id === look.outfit.role) ?? null;
            });
          }
        }
        return new Response(JSON.stringify({ ok: true, leaderboard }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: String(err) }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }
    }

    // 2.7. Реєстрація реферала (/api/referral/register)
    if (url.pathname === '/api/referral/register' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const userId = await economyIdentity(request,token,body);
        if (!userId || (body.userId && String(body.userId)!==userId)) return shopResponse({ok:false,error:'telegram-auth'},401);
        const referrerId = String(body?.referrerId || '').trim();
        if (!userId || !referrerId) {
          return new Response(JSON.stringify({ ok: false, error: 'Missing userId or referrerId' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        if (userId === referrerId) {
          return new Response(JSON.stringify({ ok: false, error: 'Cannot refer yourself' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        const db = getD1(env);
        if (!db) {
          return new Response(JSON.stringify({ ok: false, error: 'DB unavailable' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        await ensureD1Schema(db);
        const userRow = await db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).bind(userId).first();
        if (!userRow) {
          return new Response(JSON.stringify({ ok: false, error: 'User not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        if (userRow.referred_by && userRow.referred_by !== '') {
          return new Response(JSON.stringify({ ok: false, error: 'User already has a referrer' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        // Set referred_by and grant bonuses
        const registered = await db.prepare(`UPDATE users SET referred_by = ? WHERE telegram_id = ? AND COALESCE(referred_by,'')='' AND EXISTS(SELECT 1 FROM users WHERE telegram_id=?) RETURNING telegram_id`).bind(referrerId,userId,referrerId).first();
        if(!registered) return shopResponse({ok:false,error:'referral-already-registered-or-missing'},409);
        await db.prepare(`UPDATE users SET tokens = tokens + 100 WHERE telegram_id = ?`).bind(userId).run();
        await insertJetTransaction(db, userId, 100, 'Реферальний бонус — запрошений (+100 JET)');
        const refRow = await db.prepare(`SELECT tokens FROM users WHERE telegram_id = ?`).bind(referrerId).first();
        if (refRow) {
          await db.prepare(`UPDATE users SET tokens = tokens + 100 WHERE telegram_id = ?`).bind(referrerId).run();
          await insertJetTransaction(db, referrerId, 100, 'Реферальний бонус — запросив друга (+100 JET)');
        }
        return new Response(JSON.stringify({ ok: true, bonusGranted: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: String(err) }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }
    }

    // 3. ЗАХИЩЕНІ СЕРВЕРНІ ЕНДПОІНТИ АДМІНІСТРАТОРА (/api/admin/*)
    // Вимагають криптографічного підпису Telegram initData (user.id === 5905168657) або серверного ключа X-Admin-Key
    if (url.pathname.startsWith('/api/admin/')) {
      try {
        let bodyData = null;
        if (request.method === 'POST' || request.method === 'PUT') {
          bodyData = await request.json().catch(() => ({}));
        }

        const isAuthorized = await isAuthorizedAdminRequest(request, bodyData, env);
        if (!isAuthorized) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: 'Forbidden: Valid server admin key or signed Telegram initData for ID 5905168657 required',
            }),
            {
              status: 403,
              headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
            }
          );
        }

        const db = getD1(env);
        if (db) {
          await ensureD1Schema(db);
        }

        // 3.1. Список усіх зареєстрованих користувачів із D1
        if (url.pathname === '/api/admin/users' && request.method === 'GET') {
          const maintenanceMode = await getMaintenanceState(env);
          let usersList = [];

          if (db) {
            const res = await db
              .prepare(
                `SELECT * FROM users
                 ORDER BY CASE WHEN telegram_id = ? THEN 0 ELSE 1 END, datetime(created_at) DESC`
              )
              .bind(ADMIN_TELEGRAM_ID)
              .all();
            usersList = (res?.results || []).map(mapRowToProfile).filter(Boolean);
          } else {
            usersList = Array.from(MEMORY_USERS.values());
          }
          usersList = usersList.map(({ username, ...profile }) => profile);

          return new Response(
            JSON.stringify({
              ok: true,
              users: usersList,
              maintenanceMode,
              totalUsers: usersList.length,
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
            }
          );
        }

        // 3.2. Серверне оновлення балансу JET, ролей, рівня, XP та ачівок у D1
        if (url.pathname === '/api/admin/update-user' && request.method === 'POST') {
          const updatedProfile = await updateUserRecordServerSide(env, bodyData);
          if (!updatedProfile) {
            return new Response(JSON.stringify({ ok: false, error: 'Failed to update user in D1' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
            });
          }

          const { username: privateUsername, ...safeProfile } = updatedProfile;
          return new Response(JSON.stringify({ ok: true, profile: safeProfile }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }

        // 3.3. Перемикання режиму «Технічні роботи»
        if (url.pathname === '/api/admin/maintenance' && request.method === 'POST') {
          const nextState = await setMaintenanceState(env, Boolean(bodyData?.enabled));
          return new Response(JSON.stringify({ ok: true, maintenanceMode: nextState }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
      } catch (err) {
        return new Response(JSON.stringify({ ok: false, error: String(err) }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }
    }

    // 4. Telegram-вебхук (/api/telegram або /webhook) + СЕРВЕРНЕ КЕРУВАННЯ БАЗОЮ D1 ДЛЯ АДМІНА 5905168657
    if ((url.pathname === '/api/telegram' || url.pathname === '/webhook') && request.method === 'POST') {
      if (!env?.TELEGRAM_WEBHOOK_SECRET || !token) {
        console.error('telegram-webhook-unconfigured', { tokenConfigured: Boolean(token), secretConfigured: Boolean(env?.TELEGRAM_WEBHOOK_SECRET) });
        return shopResponse({ok:false,error:'webhook-unconfigured'},503);
      }
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
        console.warn('telegram-webhook-secret-mismatch');
        return shopResponse({ok:false,error:'webhook-forbidden'},403);
      }
      try {
        const update = await request.json();
        const message = update?.message;
        const text = message?.text?.trim() || '';
        const chatId = message?.chat?.id;
        const fromUser = message?.from;

        const parts = text.split(/\s+/);
        const cmd = parts[0]?.toLowerCase().split('@')[0] || '';
        const isBotOwner = String(fromUser?.id || '') === ADMIN_TELEGRAM_ID;

        if (cmd === '/start') {
          const campaign = recordCampaignStart(env, message).catch(() => {
            console.error('telegram-start-campaign-write-failed');
          });
          if (ctx?.waitUntil) ctx.waitUntil(campaign);
        }

        if (cmd === '/news' && chatId && message.chat.type === 'private') {
          await sendTelegramMessage(token, chatId, '📣 Alexov Shop News\nОновлення магазину / Shop updates\nhttps://t.me/Alexov_Shop_News');
          return shopResponse({ ok: true });
        }

        if (cmd === '/giveaway' && isBotOwner && message?.chat?.type === 'private') {
          const db = getD1(env);
          if (!db) return shopResponse({ ok: false, error: 'campaign-d1-unavailable' }, 503);
          const row = await db.prepare('SELECT COUNT(*) AS total FROM bot_start_campaign_entries WHERE campaign = ?')
            .bind(NEW_YEAR_CAMPAIGN).first();
          await sendTelegramMessage(token, chatId, `🎁 Новорічний розіграш\n1–31 грудня 2026, час Києва\nУнікальних учасників: ${row.total}`);
          return shopResponse({ ok: true });
        }

        if (chatId && isBotOwner && cmd === '/botmaintenance') {
          const arg = parts[1]?.toLowerCase();
          if (arg !== 'on' && arg !== 'off') {
            await sendTelegramMessage(token, chatId, 'Використання: /botmaintenance on або /botmaintenance off');
          } else {
            await setBotMaintenanceState(env, arg === 'on');
            await sendTelegramMessage(token, chatId, arg === 'on'
              ? 'Технічну перерву в боті увімкнено. Розсилку призупинено.'
              : 'Технічну перерву в боті вимкнено. Розсилку відновлено.');
          }
          return shopResponse({ ok: true });
        }

        if (typeof update?.callback_query?.data === 'string' && update.callback_query.data.startsWith('order-ship:')) {
          const { handleOrderShipment } = await import('./order-fulfillment.mjs');
          if (await handleOrderShipment(update, env, ORDERS_GROUP_ID)) return shopResponse({ ok: true });
        }

        if (await getBotMaintenanceState(env) && !isBotOwner) {
          if (update?.callback_query?.id) {
            await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ callback_query_id: update.callback_query.id,
                text: 'У боті технічна перерва. Спробуйте пізніше.', show_alert: true }),
            });
          } else if (chatId && message.chat?.type === 'private') {
            await sendTelegramMessage(token, chatId,
              'У Alexov Shop зараз технічна перерва. Ми працюємо над оновленням. Будь ласка, спробуйте пізніше.');
          }
          return shopResponse({ ok: true });
        }

        if (await handleProductCallback(update, env)) return shopResponse({ ok: true });

        // Game updates are isolated from profile, shop, orders and /start.
        // In groups outside the allowlist the commands are acknowledged silently.
        try {
          if (await handleScooterGame(update, env)) return shopResponse({ ok: true });
        } catch (error) {
          console.error('scooter-game-processing-failed', String(error));
          if (message && (ALLOW_ALL_CHATS || ALLOWED_GAME_CHATS.includes(String(message.chat?.id)))) {
            await sendTelegramMessage(token, message.chat.id, 'Гра тимчасово недоступна. Перевірте міграцію D1.').catch(() => {});
          }
          return shopResponse({ ok: true });
        }

        if (chatId && cmd === '/start') {
          // Deliver before D1 registration, referrals or any external statistics request.
          await sendStartGreeting(request, env, message);
          if (ctx?.waitUntil && fromUser?.id && !fromUser.is_bot) {
            ctx.waitUntil(registerStartedUser(env, fromUser, parts, token).catch(() => {
              console.warn('telegram-start-profile-update-failed');
            }));
          }
          return shopResponse({ ok: true });
        }

        if (fromUser && fromUser.id && !fromUser.is_bot) {
          await upsertUserInD1(env, fromUser).catch(() => {});
        }

        const isCallerAdmin = String(fromUser?.id || '') === ADMIN_TELEGRAM_ID;

        // Серверні команди адміністратора (доступні виключно для Telegram ID 5905168657 прямо в боті)
        if (chatId && isCallerAdmin && text.startsWith('/')) {

          if (cmd === '/admin' || cmd === '/help_admin') {
            const helpMsg = [
              `🛡 СЕРВЕРНЕ КЕРУВАННЯ CLOUDFLARE D1 (ID: ${ADMIN_TELEGRAM_ID})`,
              ``,
              `• /users — список усіх зареєстрованих користувачів, їх баланси JET, ролі та дати`,
              `• /giveaway — кількість учасників грудневого розіграшу (у приватному чаті)`,
              `• /user <id> — детальна картка користувача з бази D1`,
              `• /setjet <id> <сума> — встановити точний баланс монеток JET`,
              `• /addjet <id> <число> — нарахувати або списати монетки JET (напр. /addjet 5905168657 500)`,
              `• /setrole <id> <ролі> — присвоїти ролі Discord через кому`,
              `• /setlvl <id> <lvl> [xp] — встановити рівень та XP`,
              `• /give <id> <id_ачівки | all | reset> — видати ачівку або всі ${ALL_ACHIEVEMENT_IDS.length} ачівок`,
              `• /maintenance <on | off> — увімкнути або вимкнути технічні роботи`,
            ].join('\n');
            await sendTelegramMessage(token, chatId, helpMsg);
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/users') {
            const db = getD1(env);
            if (db) {
              await ensureD1Schema(db);
              const res = await db
                .prepare(`SELECT * FROM users ORDER BY datetime(created_at) DESC LIMIT 50`)
                .all();
              const rows = (res?.results || []).map(mapRowToProfile).filter(Boolean);
              const lines = [
                `📊 КОРИСТУВАЧІ В БАЗІ CLOUDFLARE D1 (${rows.length}):`,
                ``,
                ...rows.map((u, idx) => {
                  const regDate = String(u.createdAt || '').slice(0, 16).replace('T', ' ');
                  const loginDate = String(u.lastLoginAt || '').slice(0, 16).replace('T', ' ');
                  return `${idx + 1}. ${u.firstName} ${u.lastName || ''}\n   ID: ${u.id} | 💰 ${u.tokens} JET | LVL ${u.level} (${u.xp} XP)\n   Ролі: ${u.roles}\n   Реєстрація: ${regDate} | Вхід: ${loginDate}`;
                }),
              ];
              await sendTelegramMessage(token, chatId, lines.join('\n\n'));
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/user' && parts[1]) {
            const targetId = parts[1].trim();
            const db = getD1(env);
            if (db) {
              await ensureD1Schema(db);
              const row = await db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).bind(targetId).first();
              const u = mapRowToProfile(row);
              if (!u) {
                await sendTelegramMessage(token, chatId, `❌ Користувача з ID ${targetId} не знайдено в D1.`);
              } else {
                const info = [
                  `👤 КАРТКА КОРИСТУВАЧА D1`,
                  `• Telegram ID: ${u.id}`,
                  `• Ім'я: ${u.firstName} ${u.lastName || ''}`,
                  `• Баланс: ${u.tokens} JET`,
                  `• Рівень: LVL ${u.level} (${u.xp} XP)`,
                  `• Ролі: ${u.roles}`,
                  `• Ачівки (${u.rewards.length}/${ALL_ACHIEVEMENT_IDS.length}): ${u.rewards.join(', ')}`,
                  `• Перший вхід: ${u.createdAt}`,
                  `• Останній вхід: ${u.lastLoginAt}`,
                ].join('\n');
                await sendTelegramMessage(token, chatId, info);
              }
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if ((cmd === '/setjet' || cmd === '/addjet') && parts[1] && parts[2] !== undefined) {
            const targetId = parts[1].trim();
            const amount = Number(parts[2]);
            if (!Number.isNaN(amount)) {
              const updated = await updateUserRecordServerSide(
                env,
                cmd === '/setjet' ? { targetId, tokens: amount } : { targetId, deltaTokens: amount }
              );
              if (updated) {
                await sendTelegramMessage(
                  token,
                  chatId,
                  `✅ Баланс користувача ${updated.firstName} (ID: ${updated.id}) оновлено в D1: ${updated.tokens} JET`
                );
              }
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/setrole' && parts[1] && parts.length >= 3) {
            const targetId = parts[1].trim();
            const rolesStr = text.replace(/^\/setrole(@\S+)?\s+\S+\s+/i, '').trim();
            if (rolesStr) {
              const updated = await updateUserRecordServerSide(env, { targetId, roles: rolesStr, tags: rolesStr });
              if (updated) {
                await sendTelegramMessage(
                  token,
                  chatId,
                  `✅ Ролі користувача ${updated.firstName} (ID: ${updated.id}) оновлено в D1:\n${updated.roles}`
                );
              }
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/setlvl' && parts[1] && parts[2] !== undefined) {
            const targetId = parts[1].trim();
            const lvl = Number(parts[2]);
            const xp = parts[3] !== undefined ? Number(parts[3]) : undefined;
            if (!Number.isNaN(lvl)) {
              const updated = await updateUserRecordServerSide(env, {
                targetId,
                level: lvl,
                ...(xp !== undefined && !Number.isNaN(xp) ? { xp } : {}),
              });
              if (updated) {
                await sendTelegramMessage(
                  token,
                  chatId,
                  `✅ Рівень користувача ${updated.firstName} (ID: ${updated.id}) оновлено в D1: LVL ${updated.level} · ${updated.xp} XP`
                );
              }
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/give' && parts[1] && parts[2]) {
            const targetId = parts[1].trim();
            const achArg = parts[2].trim().toLowerCase();
            const db = getD1(env);
            if (db) {
              await ensureD1Schema(db);
              const existing = await db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).bind(targetId).first();
              const currentRewards = parseRewardsArray(existing?.rewards);
              let nextRewards = currentRewards;
              if (achArg === 'all') {
                nextRewards = [...ALL_ACHIEVEMENT_IDS];
              } else if (achArg === 'reset') {
                nextRewards = ['early-rider'];
              } else if (!currentRewards.includes(achArg)) {
                nextRewards = [...currentRewards, achArg];
              }
              const updated = await updateUserRecordServerSide(env, { targetId, rewards: nextRewards });
              if (updated) {
                await sendTelegramMessage(
                  token,
                  chatId,
                  `✅ Ачівки користувача ${updated.firstName} (ID: ${updated.id}) оновлено в D1 (${updated.rewards.length}/${ALL_ACHIEVEMENT_IDS.length}).`
                );
              }
            }
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (cmd === '/maintenance' && parts[1]) {
            const arg = parts[1].trim().toLowerCase();
            const enable = arg === 'on' || arg === '1' || arg === 'true';
            const state = await setMaintenanceState(env, enable);
            await sendTelegramMessage(
              token,
              chatId,
              state
                ? `🔒 Режим технічних робіт УВІМКНЕНО в D1 (сайт доступний тільки для ID ${ADMIN_TELEGRAM_ID}).`
                : `🟢 Режим технічних робіт ВИМКНЕНО в D1 (сайт відкритий для всіх).`
            );
            return new Response(JSON.stringify({ ok: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
        }

        // /ref command — available to all users, sends personal referral link
        if (chatId && fromUser && (cmd === '/ref' || text === '/ref')) {
          const refUserId = String(fromUser.id || '');
          const refLink = `https://t.me/Alexov_Shop_bot?start=ref_${refUserId}`;
          await sendTelegramMessage(
            token,
            chatId,
            `Реферальне посилання:\n${refLink}\n\nЗапрошуйте друзів та отримуйте по +100 JET за кожного користувача.`
          );
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }


        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        console.error('Telegram webhook processing failed');
        return new Response(JSON.stringify({ ok: false, error: 'telegram-delivery-failed' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    // 5. Роздача статичних файлів сайту (Astro build у папці public)
    if (env && env.ASSETS) {
      let assetPath;
      try { assetPath = decodeURIComponent(url.pathname).toLowerCase(); }
      catch { return new Response(null, { status: 400 }); }
      if (assetPath.endsWith('.3mf')) return new Response(null, { status: 404 });
      const asset = await env.ASSETS.fetch(request);
      if (asset.ok && (assetPath === '/models/street-team-keychain-v1.glb.gz' ||
          assetPath === '/models/fardriver-keychain-v3.glb')) {
        const headers = new Headers(asset.headers);
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        headers.set('Cross-Origin-Resource-Policy', 'same-origin');
        headers.set('X-Content-Type-Options', 'nosniff');
        return new Response(asset.body, { status: asset.status, headers });
      }
      // Telegram WebViews can retain an old HTML shell that points at stale CSS.
      // Hashed Astro assets remain cacheable; only the entry document refreshes.
      if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const headers = new Headers(asset.headers);
        headers.set('Cache-Control', 'no-store, max-age=0');
        return new Response(asset.body, { status: asset.status, headers });
      }
      return asset;
    }

    return fetch(request);
  },
};

const PREVIEW_REVIEWER_ID = '1584563923';
const isPreviewMember = id => id === ADMIN_TELEGRAM_ID || id === PREVIEW_REVIEWER_ID;
const PREVIEW_SESSION = '__Host-alexov_owner_preview';
const PREVIEW_START_PAGE = `<!doctype html>
<html lang="uk">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alexov Shop · Тестова версія</title>
<style>body{background:#101113;color:#f4f4f5;font:16px system-ui;margin:2rem}</style>
<p id="status" role="status">Відкрийте тестову версію в Telegram.</p>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<script>
  const initData = window.Telegram?.WebApp?.initData;
  const status = document.getElementById('status');
  if (initData) {
    status.textContent = 'Перевіряємо доступ…';
    fetch('/api/owner-preview/session', {
      method: 'POST',
      headers: { 'X-Telegram-Init-Data': initData }
    }).then(response => {
      if (!response.ok) throw new Error('preview-access');
      return fetch('/api/owner-preview/session');
    }).then(response => {
      if (!response.ok) throw new Error('preview-session');
      location.replace('/__owner-preview' + location.search + location.hash);
    }).catch(() => {
      status.textContent = 'Тестова версія недоступна для цього облікового запису.';
    });
  }
</script>
</html>`;

export default {
  async fetch(request, env, ctx) {
    if (/^\/podillia(?:\/|$)/.test(new URL(request.url).pathname)) return new Response(null,{status:404});
    if (!OWNER_PREVIEW) return shopWorker.fetch(request, env, ctx);

    const url = new URL(request.url);
    const token = env?.BOT_TOKEN;
    const sessionKey = token && ('owner-preview:' + token);
    const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };

    if (url.pathname === '/webhook' || url.pathname === '/api/telegram') {
      return new Response(null, { status: 404, headers });
    }

    const isSessionRequest = url.pathname === '/api/owner-preview/session';
    if (isSessionRequest && !token) return new Response(null, { status: 503, headers });
    if (isSessionRequest && request.method === 'POST') {
      const user = await verifyShopLaunch(request.headers.get('X-Telegram-Init-Data'), token);
      if (!isPreviewMember(String(user?.id))) {
        const clearCookie = `${PREVIEW_SESSION}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
        return new Response(null, { status: 403, headers: { ...headers, 'Set-Cookie': clearCookie } });
      }
      const cookie = await createProfileSession(user.id, sessionKey, PREVIEW_SESSION, 86400);
      return new Response(null, { status: 204, headers: { ...headers, 'Set-Cookie': cookie } });
    }

    const viewerId = await readProfileSession(request, sessionKey, PREVIEW_SESSION);
    const member = isPreviewMember(viewerId);
    if (isSessionRequest) {
      return new Response(null, { status: member ? 204 : 403, headers });
    }
    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return new Response(PREVIEW_START_PAGE, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (!member && url.pathname === '/__owner-preview' && request.method === 'GET') {
      return new Response(null, { status: 302, headers: {...headers, Location: '/' + url.search} });
    }
    if (!member) return new Response(null, { status: 404, headers });
    if (viewerId === PREVIEW_REVIEWER_ID && (request.method !== 'GET' || (url.pathname.startsWith('/api/') && url.pathname !== '/api/catalog' && url.pathname !== '/api/leaderboard' && !PHOTO_PATH.test(url.pathname)))) return new Response(null, {status:403,headers});

    if (url.pathname === '/api/owner-preview/december-roulette') {
      if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin || viewerId !== ADMIN_TELEGRAM_ID) {
        return shopResponse({ ok: false, error: 'forbidden' }, 403);
      }
      try { return await handleDecemberRoulette(request, env, viewerId, true); }
      catch {
        return shopResponse({ ok: false, error: 'giveaway-unavailable' }, 503);
      }
    }

    if (url.pathname === '/api/owner-preview/reviewer-menu') {
      if (viewerId !== ADMIN_TELEGRAM_ID || request.method !== 'POST' || request.headers.get('Origin') !== url.origin) {
        return new Response(null, {status:403,headers});
      }
      const menuUrl='https://owner-preview.alexov-shop.pages.dev/';
      const call=async(method, payload)=>{
        const res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:PREVIEW_REVIEWER_ID,...payload}),signal:AbortSignal.timeout(8000)});
        const result=await res.json();if(!res.ok||!result.ok)throw Error('telegram-menu');return result.result;
      };
      try{
        await call('setChatMenuButton',{menu_button:{type:'web_app',text:'Тестова версія',web_app:{url:menuUrl}}});
        const menu=await call('getChatMenuButton',{});
        return new Response(null,{status:menu.web_app?.url===menuUrl?204:502,headers});
      }catch{return new Response(null,{status:502,headers});}
    }

    if (url.pathname === '/api/owner-preview/profile-lab') {
      try {
        return await handleOwnerProfileLab(request, env, ADMIN_TELEGRAM_ID);
      } catch (error) {
        console.error('Preview profile request failed:', error);
        return shopResponse({ ok: false, error: 'unavailable' }, 503);
      }
    }

    if (url.pathname === '/__owner-preview') {
      url.pathname = '/';
      request = new Request(url, request);
    }
    const response = await shopWorker.fetch(request, env, ctx);
    const privateResponse = new Response(response.body, response);
    for (const [key, value] of Object.entries(headers)) privateResponse.headers.set(key, value);
    return privateResponse;
  },
};

// Shared by the advanced-mode Worker and the legacy Pages webhook.
export async function sendStartGreeting(request, env, message) {
  let webAppUrl = new URL(request.url).origin;
  try {
    const configured = new URL(env.WEBAPP_URL || webAppUrl);
    if (configured.protocol !== 'https:') throw new Error('invalid-webapp-url');
    webAppUrl = configured.href;
  } catch { console.warn('telegram-invalid-webapp-url-using-request-origin'); }
  webAppUrl = new URL(webAppUrl);
  const caption = [
    '❄️ ALEXOV SHOP · Зимовий сезон ❄️',
    'Вітаємо в Alexov Street Team! Тут фірмовий мерч, брелоки та кастомні таблички.',
    '',
    'Каталог товарів, актуальний баланс JET та оформлення замовлень доступні за кнопкою «Відкрити магазин» нижче.',
    '',
    '🎄 У грудні зазирни в магазин, щоб долучитися до новорічного розіграшу.',
  ].join('\n');
  const openShop = message.chat.type === 'private'
    ? { text: 'Відкрити магазин', web_app: { url: webAppUrl.href } }
    : { text: 'Відкрити магазин', url: 'https://t.me/Alexov_Shop_bot?startapp' };
  const supportUrl = new URL('/support.html', webAppUrl).href;
  const support = message.chat.type === 'private'
    ? { text: 'Підтримати розробника', web_app: { url: supportUrl } }
    : { text: 'Підтримати розробника', url: supportUrl };
  const reply_markup = { inline_keyboard: [
    [openShop],
    [support],
    [{text: 'Офіційний канал', url: 'https://t.me/Alexov_Street_Team'},
     {text: 'Менеджер', url: 'https://t.me/Alexov_Manager'}],
    [{text: 'Новини й оновлення', url: 'https://t.me/Alexov_Shop_News'}],
  ] };
  const send = async (method, payload, keyboard = reply_markup) => {
    try {
      const response = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/' + method, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: message.chat.id, reply_markup: keyboard, ...payload}),
        signal: AbortSignal.timeout(method === 'sendMessage' ? 5000 : 3500),
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        console.warn('telegram-send-failed', { method, status: response.status, errorCode: result.error_code ?? null });
        return response.status;
      }
      return true;
    } catch {
      console.warn('telegram-send-network-failed', { method });
      return false;
    }
  };
  const banner = new URL('/images/holiday-start-banner', request.url).href;
  if (await send('sendAnimation', {animation: banner + '.gif', caption}) === true) return;
  if (await send('sendPhoto', {photo: banner + '.jpg', caption}) === true) return;
  const sent = await send('sendMessage', {text: caption});
  if (sent === true) return;
  // A Telegram rejection of WebApp markup must not suppress the greeting.
  if (sent === 400 && openShop.web_app) {
    const link = {text: openShop.text, url: 'https://t.me/Alexov_Shop_bot?startapp'};
    const fallback = {inline_keyboard: [[link], [{text: support.text, url: supportUrl}], ...reply_markup.inline_keyboard.slice(2)]};
    if (await send('sendMessage', {text: caption}, fallback) === true) return;
  }
  throw new Error('telegram-greeting-failed');
}

async function registerStartedUser(env, fromUser, parts, token) {
  await upsertUserInD1(env, fromUser);
  // If started with ref parameter (/start ref_<referrerId>)
  if (/^ref_\d+$/.test(parts[1] || '') && fromUser && fromUser.id) {
    const referrerId = parts[1].slice(4);
    const userId = String(fromUser.id);
    if (referrerId && referrerId !== userId) {
      const db = getD1(env);
      if (db) {
        try {
          await ensureD1Schema(db);
          const userRow = await db.prepare(`SELECT referred_by FROM users WHERE telegram_id = ?`).bind(userId).first();
          if (userRow && (!userRow.referred_by || userRow.referred_by === '')) {
            await db.prepare(`UPDATE users SET referred_by = ? WHERE telegram_id = ?`).bind(referrerId, userId).run();
            await db.prepare(`UPDATE users SET tokens = tokens + 100 WHERE telegram_id = ?`).bind(userId).run();
            await insertJetTransaction(db, userId, 100, 'Реферальний бонус — запрошений (+100 JET)');
            const refCurrent = await db.prepare(`SELECT tokens FROM users WHERE telegram_id = ?`).bind(referrerId).first();
            if (refCurrent) {
              await db.prepare(`UPDATE users SET tokens = tokens + 100 WHERE telegram_id = ?`).bind(referrerId).run();
              await insertJetTransaction(db, referrerId, 100, 'Реферальний бонус — запросив друга (+100 JET)');
              await sendTelegramMessage(token, referrerId, `Користувач зареєструвався за вашим реферальним посиланням. Нараховано +100 JET.`).catch(() => {});
            }
          }
        } catch {}
      }
    }
  }
}
