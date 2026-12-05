const pending = '❌ СТАТУС: НЕ ВІДПРАВЛЕНО';
const shipped = '✅ СТАТУС: ВІДПРАВЛЕНО';

export function orderShipmentMarkup(orderId, isShipped = false) {
  return { inline_keyboard: [[{
    text: isShipped ? '✅ Відправлено' : '📦 Позначити відправленим',
    callback_data: `order-ship:${orderId}`,
  }]] };
}

export function appendOrderShipmentStatus(html, isShipped = false) {
  return `${html}\n\n<b>${isShipped ? shipped : pending}</b>`;
}

async function telegram(token, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(6000),
  });
  const result = await response.json();
  return response.ok && result.ok || (method.startsWith('editMessage') && response.status === 400 &&
    typeof result.description === 'string' && result.description.includes('message is not modified'));
}

export async function handleOrderShipment(update, env, groupId) {
  const callback = update.callback_query;
  const match = /^order-ship:([1-9]\d{0,15})$/.exec(callback?.data || '');
  if (!match || !callback.id) return false;
  const { message, from } = callback;
  const answer = (text, showAlert = false) => telegram(env.BOT_TOKEN, 'answerCallbackQuery', {
    callback_query_id: callback.id, text, show_alert: showAlert,
  }).catch(() => {});
  const actor = String(from?.id || '');
  if (!env.DB || String(message?.chat?.id) !== groupId || !Number.isSafeInteger(message?.message_id)
      || from?.is_bot || !/^\d{1,16}$/.test(actor)) {
    await answer('Ця кнопка працює лише в групі замовлень.', true);
    return true;
  }

  const caption = typeof message.caption === 'string';
  const original = caption ? message.caption : message.text;
  const marker = '\n\n' + pending;
  const alreadyRendered = typeof original === 'string' && original.endsWith('\n\n' + shipped);
  if (!alreadyRendered && (typeof original !== 'string' || !original.endsWith(marker))) {
    await answer('У цьому повідомленні немає статусу замовлення.', true);
    return true;
  }

  const orderId = match[1];
  const identity = [orderId, groupId, message.message_id];
  try {
    const saved = await env.DB.prepare(`UPDATE shop_orders SET shipped_at = CURRENT_TIMESTAMP, shipped_by = ?
      WHERE id = ? AND telegram_chat_id = ? AND telegram_message_id = ? AND shipped_at IS NULL
      RETURNING id`).bind(actor, ...identity).first();
    if (!saved && !await env.DB.prepare(`SELECT id FROM shop_orders
      WHERE id = ? AND telegram_chat_id = ? AND telegram_message_id = ? AND shipped_at IS NOT NULL`).bind(...identity).first()) {
      await answer('Замовлення ще синхронізується або це старе повідомлення.', true);
      return true;
    }
    if (!alreadyRendered) {
      const content = original.slice(0, -marker.length) + '\n\n';
      const entities = (caption ? message.caption_entities : message.entities) || [];
      const edited = await telegram(env.BOT_TOKEN, caption ? 'editMessageCaption' : 'editMessageText', {
        chat_id: groupId, message_id: message.message_id,
        [caption ? 'caption' : 'text']: content + shipped,
        [caption ? 'caption_entities' : 'entities']: [
          ...entities.filter(entity => entity.offset + entity.length <= content.length),
          { type: 'bold', offset: content.length, length: shipped.length },
        ],
        reply_markup: orderShipmentMarkup(orderId, true),
        ...(!caption && { link_preview_options: { is_disabled: true } }),
      }).catch(() => false);
      if (!edited) {
        await answer('Відправлення збережено. Натисніть ще раз, щоб оновити повідомлення.', true);
        return true;
      }
    }
    await answer(saved ? 'Позначено як відправлене.' : 'Замовлення вже позначено як відправлене.');
  } catch {
    await answer('Не вдалося оновити статус. Спробуйте ще раз.', true);
  }
  return true;
}
