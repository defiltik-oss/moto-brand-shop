import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import worker from '../public/_worker.js';
import { onRequestPost } from '../functions/webhook.js';
import { subscriberCount, readManualSubscribers, saveManualSubscribers } from '../public/subscriber-cache.mjs';
import cron from '../workers/subscribers.mjs';
import { VIDEOS } from '../src/data/config.ts';

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
let now = 1800000000;
Date.now = () => now * 1000;
const sqlite = new DatabaseSync(':memory:');
sqlite.exec('CREATE TABLE subscriber_cache(channel TEXT PRIMARY KEY,count INTEGER,fetched_at INTEGER,retry_at INTEGER NOT NULL)');
const DB = { prepare(sql) { return { bind(...args) { return {
  first: async () => sqlite.prepare(sql).get(...args) ?? null,
  run: async () => sqlite.prepare(sql).run(...args),
}; } }; } };
let calls = 0;
let count = '6520';
let fail = false;
const env = { DB, YOUTUBE_API_KEY: 'test-only', SUBSCRIBER_CACHE: {
  get: async () => ({ count: 6510, updatedAt: now - 3600 }),
  put: async () => {},
} };
try {
  globalThis.fetch = async () => {
    calls++;
    return fail ? new Response('{}', {status: 503}) : Response.json({items: [{statistics: {subscriberCount: count}}]});
  };
  assert.equal((await subscriberCount(DB, env)).count, 6520);
  await Promise.all(Array.from({length: 8}, () => subscriberCount(DB, env)));
  assert.equal(calls, 1);
  now += 60; count = '6530';
  await cron.scheduled({}, env);
  assert.equal((await subscriberCount(DB, env)).count, 6530);
  assert.equal(calls, 2);
  now += 60; fail = true;
  const stale = await subscriberCount(DB, env);
  assert.equal(stale.count, 6530);
  assert.equal(stale.stale, true);
  await subscriberCount(DB, env);
  assert.equal(calls, 3);
  now += 60; fail = false; count = '';
  assert.equal((await subscriberCount(DB, env)).count, 6530);
  now += 60; count = '6540';
  await Promise.all(Array.from({length: 8}, () => subscriberCount(DB, env)));
  assert.equal(calls, 5);
  sqlite.prepare('UPDATE subscriber_cache SET retry_at=fetched_at+3600').run();
  now += 61; count = '6550';
  assert.equal((await subscriberCount(DB, env)).count, 6550);

  // First run and broken D1 still return a numeric, explicitly stale fallback.
  const noKey = await subscriberCount(null, {YOUTUBE_CHANNEL_HANDLE: '@missing-key'});
  assert.equal(noKey.count, 6520);
  assert.equal(noKey.source, 'fallback');
  assert.equal(noKey.updatedAt, null);
  assert.equal(noKey.status, 'api-key-missing');
  const brokenDB = {prepare() { throw new Error('no such table'); }};
  const backup = await subscriberCount(brokenDB, {
    YOUTUBE_CHANNEL_HANDLE: '@kv-backup',
    SUBSCRIBER_CACHE: {get: async () => ({count: 6570, updatedAt: now - 86400})},
  });
  assert.equal(backup.count, 6570);
  assert.equal(backup.source, 'kv');
  globalThis.fetch = async () => Response.json({items: [{statistics: {subscriberCount: 6580}}]});
  const numeric = await subscriberCount(brokenDB, {YOUTUBE_CHANNEL_HANDLE: '@numeric', YOUTUBE_API_KEY: 'test'});
  assert.equal(numeric.count, 6580);
  assert.equal(numeric.source, 'youtube');
  globalThis.fetch = async () => Response.json({error: {errors: [{reason: 'quotaExceeded'}]}}, {status: 403});
  const quota = await subscriberCount(null, {YOUTUBE_CHANNEL_HANDLE: '@quota', YOUTUBE_API_KEY: 'test'});
  assert.equal(quota.count, 6520);
  assert.equal(quota.status, 'youtube-quota-exceeded');
  const endpoint = await worker.fetch(new Request('https://shop.test/api/catalog/subscribers'), {});
  assert.equal(endpoint.status, 200);
  assert.equal(typeof (await endpoint.json()).count, 'number');

  assert.equal((await readManualSubscribers(DB, env)).count, 6550);
  await saveManualSubscribers(DB, 7001);
  now += 60; count = '6560';
  globalThis.fetch = async () => Response.json({items: [{statistics: {subscriberCount: count}}]});
  await cron.scheduled({}, env);
  const manual = await worker.fetch(new Request('https://shop.test/api/catalog/subscribers'), env);
  assert.deepEqual(await manual.json(), {count: 7001, updatedAt: now - 60, source: 'manual', stale: false});

  // Greeting must arrive even when D1 never settles, with a real Telegram sender.
  let d1Touched = false;
  let background;
  globalThis.fetch = async () => Response.json({ok: true});
  const stuckDB = {prepare() { d1Touched = true; return {run: () => new Promise(() => {}), bind() {return this;}, first: () => new Promise(() => {})}; }};
  const quickStart = await worker.fetch(new Request('https://shop.test/webhook', {
    method: 'POST', headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'secret'},
    body: JSON.stringify({message: {from: {id: 123}, chat: {id: 123, type: 'private'}, date: Date.parse('2026-12-02T12:00:00Z') / 1000, text: '/start advert_winter'}}),
  }), {DB: stuckDB, BOT_TOKEN: 'test', TELEGRAM_WEBHOOK_SECRET: 'secret'}, {waitUntil(promise) {background = promise;}});
  assert.equal(quickStart.status, 200);
  assert.ok(background);

  const botEnv = { BOT_TOKEN: 'test-only', TELEGRAM_WEBHOOK_SECRET: 'secret', WEBAPP_URL: 'https://shop.test/' };
  for (const endpoint of ['/webhook', '/api/telegram', 'legacy']) {
    for (const mode of ['animation', 'photo', 'fallback', 'network', 'failure', 'invalid-webapp']) {
      const sent = [];
      globalThis.fetch = async (url, options) => {
        sent.push({method: String(url).split('/').at(-1), body: JSON.parse(options.body)});
        if (String(url).endsWith('/sendAnimation')) return Response.json({ok: mode === 'animation'});
        if (String(url).endsWith('/sendPhoto')) {
          if (mode === 'network') throw new Error('network');
          return Response.json({ok: mode === 'photo'});
        }
        if (mode === 'invalid-webapp' && sent.length === 3) {
          return Response.json({ok: false, error_code: 400}, {status: 400});
        }
        return Response.json({ok: mode !== 'failure'});
      };
      const request = new Request('https://hook.test' + (endpoint === 'legacy' ? '/webhook' : endpoint), {
        method: 'POST', headers: {'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'secret'},
        body: JSON.stringify({message: {chat: {id: 123, type: 'private'}, text: '/start@Alexov_Shop_bot'}}),
      });
      const response = endpoint === 'legacy' ? await onRequestPost({request, env: botEnv}) : await worker.fetch(request, botEnv);
      assert.equal(response.status, mode === 'failure' ? 502 : 200);
      assert.equal(sent[0].body.animation, 'https://hook.test/images/holiday-start-banner.gif');
      if (sent[1]?.method === 'sendPhoto') assert.equal(sent[1].body.photo, 'https://hook.test/images/holiday-start-banner.jpg');
      assert.match(sent[0].body.caption, /Зимовий сезон/);
      assert.match(sent[0].body.caption, /оформлення замовлень/);
      assert.equal(sent[0].body.reply_markup.inline_keyboard[0][0].web_app.url, 'https://shop.test/');
      assert.equal(sent[0].body.reply_markup.inline_keyboard[1][0].web_app.url, 'https://shop.test/support.html');
      assert.match(fs.readFileSync('public/support.html', 'utf8'), /5355 1770 9606 8479/);
      assert.equal(sent.length, mode === 'animation' ? 1 : mode === 'photo' ? 2 : mode === 'invalid-webapp' ? 4 : 3);
      if (sent[2]?.body.text) assert.match(sent[2].body.text, /Зимовий сезон/);
      if (mode === 'invalid-webapp') {
        assert.equal(sent[3].body.reply_markup.inline_keyboard[0][0].url, 'https://t.me/Alexov_Shop_bot?startapp');
      }
    }
  }

  assert.equal(VIDEOS[0].youtubeId, 'O0W9kGQeMLo');
  assert.equal(new Set(VIDEOS.map(v => v.youtubeId)).size, VIDEOS.length);
  assert.deepEqual(VIDEOS.map(v => v.number), [1, 2, 3, 4, 5]);
  // Exercise selection through the client entry point, including returning to video 1.
  const items = VIDEOS.map((video, index) => ({
    hidden: index === 0,
    classList: {add() {}, remove() {}},
    addEventListener(_, fn) { this.click = fn; },
    getAttribute(key) { return {'data-yt-id': video.youtubeId, 'data-yt-thumb': video.thumb}[key] || ''; },
    querySelector() { return {textContent: video.titleUk}; },
  }));
  const stage = {setAttribute(_, value) { this.id = value; }};
  const mount = {innerHTML: ''};
  const document = {
    getElementById: id => ({'yt-player-stage': stage, 'yt-iframe-mount': mount}[id] || null),
    querySelectorAll: () => items,
  };
  const main = fs.readFileSync('src/scripts/main.ts', 'utf8').replace(/\r\n/g, '\n');
  const source = main.slice(main.indexOf('function initYouTubePlaylist()'), main.indexOf('/* =========================================================\n   7.'));
  vm.runInNewContext(ts.transpile(source) + ';initYouTubePlaylist();', {document});
  for (const index of [1, 4, 0]) {
    items[index].click();
    assert.equal(items.filter(item => item.hidden).length, 1);
    assert.equal(items[index].hidden, true);
    assert.equal(stage.id, VIDEOS[index].youtubeId);
    assert.ok(mount.innerHTML.includes(VIDEOS[index].youtubeId));
  }
  console.log('PASS: subscriber refresh/concurrency/failure, both webhooks/fallbacks, unique video order and switching');
} finally {
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
  sqlite.close();
}
