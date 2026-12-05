import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const channelId = '-1005700919624';
const channelUsername = 'alexov_shop_news';
const selectedRelease = process.argv.find(arg => arg.startsWith('--release='))?.slice('--release='.length) ?? '2026-12-01';
if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedRelease)) throw new Error('Use --release=YYYY-MM-DD.');
const releaseFile = new URL(`../CHANGELOG_${selectedRelease}.md`, import.meta.url);
const envFile = new URL('../.env', import.meta.url);

function plainText(html) {
  return html
    .replace(/<a href="([^"]+)">([^<]+)<\/a>/g, '$2 ($1)')
    .replace(/<\/?(?:b|blockquote)(?: expandable)?>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({
      amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'",
    })[entity]);
}

async function telegram(token, method, payload) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error(`Мережевий збій під час ${method}. Якщо це sendMessage, перевір канал перед повторним запуском.`);
  }

  const data = await response.json().catch(() => null);
  if (response.ok && data?.ok === true) return data.result;

  const description = typeof data?.description === 'string' ? data.description : '';
  const status = data?.error_code ?? response.status;
  const error = new Error(`Telegram ${method} (${status})${description ? ' — ' + description.replaceAll(token, '[BOT_TOKEN]') : ''}`);
  error.formatRejected = method === 'sendMessage' && response.status === 400 && data?.ok === false &&
    /(?:can(?:not|'t) parse (?:message )?entities|unsupported (?:start|end) tag)/i.test(description);
  throw error;
}

async function main() {
  const markdown = await readFile(releaseFile, 'utf8');
  const html = markdown.match(/^```html\r?\n([\s\S]+?)\r?\n```[ \t]*$/m)?.[1].trim();
  if (!html || !html.includes('<blockquote expandable>')) {
    throw new Error('У файлі релізу не знайдено HTML-блок із розгортаними цитатами.');
  }
  const fallback = plainText(html);
  if (fallback.length > 4096) throw new Error('Текст перевищує ліміт Telegram у 4096 символів.');
  if (process.argv.includes('--dry-run')) {
    console.log(html);
    return;
  }

  if (!process.env.BOT_TOKEN?.trim()) {
    try {
      process.loadEnvFile(fileURLToPath(envFile));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const token = process.env.BOT_TOKEN?.trim();
  if (!token) throw new Error('Задай BOT_TOKEN у змінних середовища або в .env у корені цього репозиторію.');
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) throw new Error('BOT_TOKEN має некоректний формат.');

  const channel = await telegram(token, 'getChat', { chat_id: channelId });
  if (channel.type !== 'channel' || String(channel.id) !== channelId ||
      channel.username?.toLowerCase() !== channelUsername) {
    throw new Error('Telegram повернув інший канал. Перевір ID і username.');
  }

  const message = { chat_id: channelId, link_preview_options: { is_disabled: true } };
  let sent;
  try {
    sent = await telegram(token, 'sendMessage', { ...message, text: html, parse_mode: 'HTML' });
  } catch (error) {
    if (!error.formatRejected) throw error;
    console.warn('Telegram відхилив HTML. Надсилаю той самий пост у текстовому форматі.');
    sent = await telegram(token, 'sendMessage', { ...message, text: fallback });
  }
  console.log(`Опубліковано: https://t.me/Alexov_Shop_News/${sent.message_id}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
