import { recordCampaignStart, sendStartGreeting } from '../public/_worker.js';
/**
 * Cloudflare Pages Function / Worker для Telegram-бота Alexov Shop (/webhook)
 *
 * Змінні середовища (Cloudflare Pages -> Settings -> Environment variables):
 * - BOT_TOKEN: токен вашого Telegram-бота від @BotFather
 * - WEBAPP_URL: URL міні-додатка (за замовчуванням визначається автоматично з домену запиту)
 */


export async function onRequestPost(context) {
  const { request, env } = context;
  const botToken = env.BOT_TOKEN;
  const forwardGroupId = String(env.FORWARD_GROUP_ID || '').trim();
  if (!env.TELEGRAM_WEBHOOK_SECRET || !botToken) return new Response('Webhook not configured', {status:503});
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response('Forbidden', {status:403});
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const message = update?.message;
  const text = message?.text?.trim() || '';

  if (message?.chat?.id && /^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
    const campaign = recordCampaignStart(env, message).catch(() => {
      console.error('telegram-start-campaign-write-failed');
    });
    context.waitUntil?.(campaign);
    try {
      await sendStartGreeting(request, env, message);
    } catch {
      return new Response('Telegram delivery failed', {status: 502});
    }
  } else if (
    message?.chat?.id &&
    forwardGroupId &&
    String(message.chat.id) !== forwardGroupId &&
    message?.chat?.type === 'private' &&
    (message?.photo || message?.document || message?.text)
  ) {
    await fetch(`https://api.telegram.org/bot${botToken}/forwardMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: forwardGroupId,
        from_chat_id: message.chat.id,
        message_id: message.message_id,
      }),
    });
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
