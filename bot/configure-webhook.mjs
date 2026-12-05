// Run with BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and WEBAPP_URL set in the environment.
// The same token and secret must be configured on the deployed Cloudflare Worker.
import { ALLOWED_GAME_CHATS, ALLOW_ALL_CHATS } from '../public/scooter-game.mjs';
const { BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, WEBAPP_URL } = process.env;
const checkOnly = process.argv.includes('--check');
if (!BOT_TOKEN || (!checkOnly && (!/^[A-Za-z0-9_-]{1,256}$/.test(TELEGRAM_WEBHOOK_SECRET || '') || !WEBAPP_URL))) {
  throw new Error('Set BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET (1–256 letters/digits/_/-) and WEBAPP_URL');
}
const site = checkOnly ? null : new URL(WEBAPP_URL);
if (site && site.protocol !== 'https:') throw new Error('WEBAPP_URL must use HTTPS');
async function telegram(method, body) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
  } catch { throw new Error(`Telegram ${method} could not be reached`); }
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(`Telegram ${method} failed (${data.error_code || response.status})`);
  return data.result;
}
const bot = await telegram('getMe', {});
if (bot.username?.toLowerCase() !== 'alexov_shop_bot') {
  throw new Error('BOT_TOKEN belongs to a different bot: @' + (bot.username || 'unknown'));
}
if (checkOnly) {
  const info = await telegram('getWebhookInfo', {});
  console.log(JSON.stringify({bot: bot.username, ...info}, null, 2));
  process.exit(0);
}
// Check the deployed secret before changing Telegram's delivery configuration.
const webhook = new URL('/webhook', site).href;
const probe = await fetch(webhook, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': TELEGRAM_WEBHOOK_SECRET },
  body: '{}', signal: AbortSignal.timeout(15000),
});
if (!probe.ok || (await probe.json()).ok !== true) throw new Error(`Deployed webhook check failed (${probe.status}); check Cloudflare secrets and deployment`);
await telegram('setWebhook', { url: webhook, secret_token: TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false });
const gameCommands = [
  {command:'tuning',description:'Налаштувати самокат раз на 24 години'},
  {command:'duel',description:'Викликати гравця на заїзд зі ставкою'},
  {command:'top',description:'Рейтинг самокатів цього чату'},
  {command:'global_top',description:'Загальний рейтинг самокатів'},
  {command:'stats',description:'Статистика свого самоката'},
  {command:'help',description:'Правила та команди гри'},
];
for (const chatId of ALLOW_ALL_CHATS ? [null] : ALLOWED_GAME_CHATS) {
  await telegram('setMyCommands', {
    commands:gameCommands,
    scope:chatId === null ? {type:'all_group_chats'} : {type:'chat',chat_id:Number(chatId)},
  });
}
await telegram('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Магазин', web_app: { url: site.href } } });
const info = await telegram('getWebhookInfo', {});
if (info.url !== webhook) throw new Error('Webhook URL verification failed');
console.log(JSON.stringify({ configured: true, pendingUpdates: info.pending_update_count, url: info.url, lastErrorAt: info.last_error_date ?? null, lastError: info.last_error_message ?? null }));
