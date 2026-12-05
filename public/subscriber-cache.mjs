export const SUBSCRIBER_REFRESH_SECONDS = 60;
// Historical site value, used only until a successful API/cache value is available.
export const SUBSCRIBER_FALLBACK_COUNT = 6520;
const memory = new Map();

async function bounded(operation, milliseconds = 1000) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('cache-timeout')), milliseconds); }),
    ]);
  } finally { clearTimeout(timer); }
}
function validCount(value) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}
function record(count, updatedAt, source) {
  const value = validCount(count);
  return value === null ? null : { count: value, updatedAt: Number.isSafeInteger(updatedAt) && updatedAt > 0 ? updatedAt : null, source };
}

export async function subscriberCount(db, env) {
  const channel = env.YOUTUBE_CHANNEL_HANDLE || '@Alexov_STREET_TEAM_official';
  const now = Math.floor(Date.now() / 1000);
  const key = 'youtube:' + channel;
  let status = env.YOUTUBE_API_KEY ? 'cached' : 'api-key-missing';
  let row = null;
  let usableDB = Boolean(db);
  try {
    if (db) row = await bounded(() => db.prepare('SELECT count,fetched_at,retry_at FROM subscriber_cache WHERE channel=?').bind(channel).first());
  } catch { usableDB = false; status = 'd1-unavailable'; }
  let best = record(row?.count, row?.fetched_at, 'd1');
  const fresh = value => value?.updatedAt && now - value.updatedAt < SUBSCRIBER_REFRESH_SECONDS && value.updatedAt <= now;
  if (!fresh(best)) {
    let kv = null;
    try { if (env.SUBSCRIBER_CACHE) kv = await bounded(() => env.SUBSCRIBER_CACHE.get(key, 'json')); } catch {}
    for (const candidate of [record(kv?.count, kv?.updatedAt, 'kv'), memory.get(channel)?.value]) {
      if (candidate && (!best || (candidate.updatedAt || 0) > (best.updatedAt || 0))) best = candidate;
    }
  }
  const legacyHour = row?.fetched_at && row.retry_at === row.fetched_at + 3600;
  const due = !row || row.retry_at <= now || (legacyHour && row.fetched_at <= now - SUBSCRIBER_REFRESH_SECONDS);
  if (!fresh(best) && env.YOUTUBE_API_KEY && due && (memory.get(channel)?.retryAt || 0) <= now) {
    let acquired = !usableDB;
    if (usableDB) {
      try {
        acquired = Boolean(await bounded(() => db.prepare(
          'INSERT INTO subscriber_cache(channel,retry_at) VALUES(?,?) ON CONFLICT(channel) DO UPDATE SET retry_at=excluded.retry_at WHERE subscriber_cache.retry_at<=? OR (subscriber_cache.retry_at=subscriber_cache.fetched_at+3600 AND subscriber_cache.fetched_at<=?) RETURNING channel'
        ).bind(channel, now + SUBSCRIBER_REFRESH_SECONDS, now, now - SUBSCRIBER_REFRESH_SECONDS).first()));
      } catch { acquired = true; usableDB = false; status = 'd1-unavailable'; }
    }
    if (acquired && (memory.get(channel)?.retryAt || 0) <= now) {
      memory.set(channel, {value: best, retryAt: now + SUBSCRIBER_REFRESH_SECONDS});
      try {
        const url = new URL('https://www.googleapis.com/youtube/v3/channels');
        url.search = new URLSearchParams({part: 'statistics', forHandle: channel, key: env.YOUTUBE_API_KEY});
        const response = await fetch(url, {signal: AbortSignal.timeout(4000)});
        const body = await response.json();
        if (!response.ok) {
          const reason = body.error?.errors?.[0]?.reason;
          status = ['quotaExceeded', 'dailyLimitExceeded'].includes(reason) ? 'youtube-quota-exceeded' : 'youtube-http-' + response.status;
          throw new Error('upstream-failed');
        }
        const stats = body.items?.[0]?.statistics;
        const count = validCount(stats?.subscriberCount);
        if (stats?.hiddenSubscriberCount || count === null) {
          status = 'youtube-count-unavailable';
          throw new Error('upstream-failed');
        }
        best = record(count, now, 'youtube');
        memory.set(channel, {value: best, retryAt: now + SUBSCRIBER_REFRESH_SECONDS});
        status = 'ok';
        if (usableDB) {
          try {
            await bounded(() => db.prepare('UPDATE subscriber_cache SET count=?,fetched_at=?,retry_at=? WHERE channel=?')
              .bind(count, now, now + SUBSCRIBER_REFRESH_SECONDS, channel).run());
          } catch { status = 'd1-write-failed'; }
        }
        // Durable last-known value. Never expire it or replace it with a placeholder.
        if (env.SUBSCRIBER_CACHE) {
          try { await bounded(() => env.SUBSCRIBER_CACHE.put(key, JSON.stringify(best))); } catch {}
        }
      } catch {
        if (status === 'cached' || status === 'ok') status = 'youtube-unavailable';
        console.warn('subscriber-refresh-failed', {status});
      }
    }
  }
  best ||= record(validCount(env.YOUTUBE_FALLBACK_COUNT) ?? SUBSCRIBER_FALLBACK_COUNT, null, 'fallback');
  return {...best, stale: !fresh(best), configured: Boolean(env.YOUTUBE_API_KEY), status};
}

const MANUAL_SUBSCRIBER_KEY = 'manual:youtube';

export async function readManualSubscribers(db, env) {
  const fallback = validCount(env.YOUTUBE_FALLBACK_COUNT) ?? SUBSCRIBER_FALLBACK_COUNT;
  if (db) {
    try {
      const channel = env.YOUTUBE_CHANNEL_HANDLE || '@Alexov_STREET_TEAM_official';
      const row = await bounded(() => db.prepare(
        'SELECT channel,count,fetched_at FROM subscriber_cache WHERE channel IN (?,?) AND count >= 0 ORDER BY channel = ? DESC LIMIT 1'
      ).bind(MANUAL_SUBSCRIBER_KEY, channel, MANUAL_SUBSCRIBER_KEY).first());
      if (validCount(row?.count) !== null) {
        const manual = row.channel === MANUAL_SUBSCRIBER_KEY;
        return {...record(row.count, row.fetched_at, manual ? 'manual' : 'd1'), stale: !manual};
      }
    } catch {
      console.warn('manual-subscriber-read-failed');
    }
  }
  return {...record(fallback, null, 'fallback'), stale: true};
}

export async function saveManualSubscribers(db, count) {
  const updatedAt = Math.floor(Date.now() / 1000);
  await db.prepare(
    'INSERT INTO subscriber_cache(channel,count,fetched_at,retry_at) VALUES(?,?,?,0) ON CONFLICT(channel) DO UPDATE SET count=excluded.count,fetched_at=excluded.fetched_at'
  ).bind(MANUAL_SUBSCRIBER_KEY, count, updatedAt).run();
  return {count, updatedAt, source: 'manual', stale: false};
}
