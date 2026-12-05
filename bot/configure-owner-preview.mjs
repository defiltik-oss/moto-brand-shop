const token = process.env.BOT_TOKEN;
const previewChatIds = [5905168657, 1584563923];
const previewUrl = 'https://owner-preview.alexov-shop.pages.dev/';
const action = process.argv[2];

if (!token || !['--enable', '--reset'].includes(action)) {
  throw new Error('Set BOT_TOKEN and choose --enable or --reset.');
}

async function telegram(method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => { throw new Error(`Telegram ${method} could not be reached.`); });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(`Telegram ${method} failed (${response.status}).`);
  return data.result;
}

const bot = await telegram('getMe', {});
if (bot.username?.toLowerCase() !== 'alexov_shop_bot') throw new Error('BOT_TOKEN must belong to @Alexov_Shop_bot.');

const enabled = action === '--enable';
if (enabled) {
  const checks = [
    ['/api/owner-preview/session', 403],
    ['/__owner-preview', 404],
    ['/images/holiday-light-strand.webp', 404],
    ['/podillia/index.html', 404],
  ];
  const responses = await Promise.all(checks.map(([path]) =>
    fetch(new URL(path, previewUrl), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })));
  if (responses[0].status === 503) throw new Error('Set BOT_TOKEN in the Cloudflare Pages Preview environment.');
  if (responses.some((response, index) =>
    response.status !== checks[index][1] ||
    response.headers.get('X-Robots-Tag') !== 'noindex, nofollow' ||
    !response.headers.get('Cache-Control')?.includes('no-store'))) {
    throw new Error('Deploy the gated owner preview before enabling the private menu.');
  }
}

for (const chatId of previewChatIds) {
await telegram('setChatMenuButton', {
  chat_id: chatId,
  menu_button: enabled
    ? { type: 'web_app', text: 'Тестова версія', web_app: { url: previewUrl } }
    : { type: 'default' },
});
const menu = await telegram('getChatMenuButton', { chat_id: chatId });
if (enabled ? menu.web_app?.url !== previewUrl : menu.type !== 'default') {
  throw new Error('The private menu could not be verified.');
}
}
console.log(enabled ? 'Owner preview menu enabled.' : 'Owner menu reset to the default.');
