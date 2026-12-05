const BOT_NAME = 'Alexov_Shop_bot';

export async function queueProductBroadcast(db, product, kind) {
  // One D1 batch makes the product announcement and its audience atomic.
  const snapshot = {
    id: product.id, titleUk: product.titleUk, descriptionUk: product.descriptionUk,
    price: product.price, image: product.image,
    variants: (product.colorVariants || []).map(({ id, nameUk }) => ({ id, nameUk })),
  };
  const result = await db.prepare(
    'INSERT INTO product_broadcasts(product_id,kind,details) VALUES(?,?,?) RETURNING id'
  ).bind(product.id, kind, JSON.stringify(snapshot)).first();
  await db.prepare(`INSERT INTO product_broadcast_recipients(broadcast_id,telegram_id)
    SELECT ?, telegram_id FROM users WHERE telegram_id GLOB '[0-9]*' AND length(telegram_id) BETWEEN 1 AND 20`
  ).bind(result.id).run();
  return result.id;
}

function shopUrl(env) {
  try {
    const url = new URL(env.WEBAPP_URL || 'https://alexov-shop.pages.dev');
    if (url.protocol === 'https:') return url.origin;
  } catch {}
  return 'https://alexov-shop.pages.dev';
}

function productLink(productId, broadcastId, action = 'product') {
  const launch = productId.length <= 56 ? productId : String(broadcastId);
  return `https://t.me/${BOT_NAME}?startapp=${action}_${launch}`;
}

function productKeyboard(broadcastId, productId, env) {
  const launch = productId.length <= 56 ? productId : String(broadcastId);
  const url = new URL(shopUrl(env));
  url.searchParams.set('start_param', `product_${launch}`);
  return { inline_keyboard: [
    [{ text: 'Переглянути в магазині', web_app: { url: url.href } }],
  ] };
}

export async function telegramRequest(token, method, data) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: AbortSignal.timeout(12000),
  });
  const json = await response.json();
  if (!response.ok || !json.ok) {
    const error = new Error(`Telegram ${method}: ${response.status}`);
    error.status = response.status;
    error.retryAfter = Number(json.parameters?.retry_after || 0);
    throw error;
  }
  return json.result;
}

export async function sendProductAnnouncement(env, recipient) {
  const product = JSON.parse(recipient.details);
  const title = String(product.titleUk || 'Товар').slice(0, 100);
  const description = String(product.descriptionUk || '').replace(/\s+/g, ' ').slice(0, 370);
  const colors = (product.variants || []).map(variant => variant.nameUk).filter(Boolean).join(' та ');
  const caption = [
    recipient.kind === 'restock' ? 'Товар знову в наявності!' : 'У нас з’явився новий товар у наявності!',
    'Бажаєте переглянути?', '', title,
    ...(description ? [description] : []),
    ...(colors ? [`Доступні кольори: ${colors}. Оберіть потрібний варіант у магазині.`] : []),
    `Ціна: ${Number(product.price)} ₴`,
  ].join('\n');
  const data = { chat_id: recipient.telegram_id, reply_markup: productKeyboard(recipient.broadcast_id, product.id, env) };
  if (product.image) {
    try {
      await telegramRequest(env.BOT_TOKEN, 'sendPhoto', {
        ...data, photo: new URL(product.image, shopUrl(env)).href, caption,
      });
      return;
    } catch (error) {
      // A broken image must not prevent a text announcement. Auth and rate-limit
      // failures should be retried/marked as failed by the scheduled worker.
      if (error.status !== 400) throw error;
    }
  }
  await telegramRequest(env.BOT_TOKEN, 'sendMessage', { ...data, text: caption });
}

export async function runProductBroadcasts(env) {
  if (!env.DB || !env.BOT_TOKEN) throw new Error('Broadcast DB or BOT_TOKEN is missing');
  const maintenance = await env.DB.prepare(
    "SELECT value FROM app_settings WHERE key='bot_maintenance_mode'"
  ).first();
  if (maintenance?.value === '1') return;
  const deadline = Date.now() + 20_000;
  const now = Math.floor(Date.now() / 1000);
  const { results } = await env.DB.prepare(`SELECT r.broadcast_id,r.telegram_id,b.kind,b.details
    FROM product_broadcast_recipients r JOIN product_broadcasts b ON b.id=r.broadcast_id
    WHERE (r.state='pending' OR (r.state='sending' AND r.lease_until<?))
      AND r.next_attempt_at<=? ORDER BY r.broadcast_id,r.telegram_id LIMIT 24`
  ).bind(now, now).all();
  for (const row of results) {
    if (Date.now() >= deadline) break;
    // Atomic lease prevents two concurrent scheduled invocations sending the same row.
    const claimed = await env.DB.prepare(`UPDATE product_broadcast_recipients
      SET state='sending',lease_until=?,attempts=attempts+1
      WHERE broadcast_id=? AND telegram_id=? AND next_attempt_at<=?
        AND (state='pending' OR (state='sending' AND lease_until<?)) RETURNING attempts`
    ).bind(now + 90, row.broadcast_id, row.telegram_id, now, now).first();
    if (!claimed) continue;
    try {
      await sendProductAnnouncement(env, row);
      await env.DB.prepare(`UPDATE product_broadcast_recipients
        SET state='sent',lease_until=0,sent_at=CURRENT_TIMESTAMP
        WHERE broadcast_id=? AND telegram_id=?`
      ).bind(row.broadcast_id, row.telegram_id).run();
    } catch (error) {
      const permanent = [400, 403, 404].includes(error.status) || claimed.attempts >= 6;
      const delay = Math.max(Number(error.retryAfter || 0), Math.min(3600, 60 * 2 ** claimed.attempts));
      await env.DB.prepare(`UPDATE product_broadcast_recipients
        SET state=?,lease_until=0,next_attempt_at=? WHERE broadcast_id=? AND telegram_id=?`
      ).bind(permanent ? 'failed' : 'pending', now + delay, row.broadcast_id, row.telegram_id).run();
      console.warn('product-broadcast-send-failed', { status: error.status || 'network', broadcast: row.broadcast_id });
      if (error.status === 429) break;
    }
  }
  await env.DB.prepare(`UPDATE product_broadcasts SET finished_at=CURRENT_TIMESTAMP
    WHERE finished_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM product_broadcast_recipients r WHERE r.broadcast_id=product_broadcasts.id
      AND r.state IN ('pending','sending'))`).run();
}

export async function handleProductCallback(update, env) {
  const cb = update?.callback_query;
  if (!cb || !/^b[pvc]:\d+(?::\d+)?$/.test(cb.data || '')) return false;
  const answer = async (message) => telegramRequest(env.BOT_TOKEN, 'answerCallbackQuery', {
    callback_query_id: cb.id, ...(message ? { text: message, show_alert: true } : {}),
  }).catch(() => {});
  const chatId = cb.message?.chat?.id;
  const userId = String(cb.from?.id || '');
  if (cb.message?.chat?.type !== 'private' || String(chatId) !== userId || !env.DB) {
    await answer('Оформлення доступне лише в особистому чаті з ботом.');
    return true;
  }
  const broadcastId = Number(cb.data.split(':')[1]);
  const row = await env.DB.prepare(`SELECT b.product_id FROM product_broadcasts b
    JOIN product_broadcast_recipients r ON r.broadcast_id=b.id
    WHERE b.id=? AND r.telegram_id=?`).bind(broadcastId, userId).first();
  if (!row) {
    await answer('Це повідомлення більше неактуальне.');
    return true;
  }
  const maintenance = await env.DB.prepare("SELECT value FROM app_settings WHERE key='maintenance_mode'").first();
  if (maintenance?.value === '1') {
    await answer('У магазині тривають технічні роботи. Спробуйте пізніше.');
    return true;
  }
  const actual = await env.DB.prepare('SELECT details,hidden FROM products WHERE id=?')
    .bind(row.product_id).first();
  const product = actual && JSON.parse(actual.details);
  if (!product || actual.hidden || product.statusType !== 'in_stock') {
    await answer('Зараз товар недоступний для замовлення.');
    return true;
  }
  await answer();
  // Never create an order in the bot: it lacks customer details, delivery and payment receipt.
  // Legacy bv/bc buttons follow the same safe path as the new bp button.
  await telegramRequest(env.BOT_TOKEN, 'sendMessage', {
    chat_id: chatId,
    text: 'Замовлення оформлюється в магазині. Заповніть ПІБ, номер телефону та доставку, прикріпіть чек. Після цього повна заявка надійде менеджеру.',
    reply_markup: { inline_keyboard: [[{
      text: 'Оформити в магазині', url: productLink(row.product_id, broadcastId, 'order'),
    }]] },
  });
  return true;
}
