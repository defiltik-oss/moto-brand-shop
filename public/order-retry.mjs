import { appendOrderShipmentStatus, orderShipmentMarkup } from './order-fulfillment.mjs';

const ORDERS_GROUP_ID = '-1004321813879';

function orderMessage(row) {
  const order = JSON.parse(row.order_details);
  return [
    `Нове замовлення #${row.id}`,
    `Товар: ${order.productTitle || ''}`,
    ...(order.color ? [`Колір: ${order.color}`] : []),
    ...(order.size ? [`Розмір: ${order.size}`] : []),
    `Кількість: ${order.qty || '1'} | Сума: ${order.totalAmount || ''} грн`,
    '',
    'Інформація про клієнта:',
    `Ім'я: ${order.fullName || 'Не вказано'}`,
    `Телефон: ${order.phone || 'Не вказано'}`,
    `Доставка: ${order.npBranch || 'Не вказано'}`,
    ...(row.telegram_id ? [`Telegram ID: ${row.telegram_id}`] : []),
  ].join('\n').slice(0, 980);
}

async function sendReceipt(token, row) {
  if (!row.receipt_data) throw new Error('missing-order-receipt');
  const metadata = JSON.parse(row.receipt_metadata || '{}');
  const contents = new Uint8Array(row.receipt_data);
  const parent = String(row.telegram_chat_id) === ORDERS_GROUP_ID && row.telegram_message_id;
  const summary = orderMessage(row).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const method of ['sendPhoto', 'sendDocument']) {
    const body = new FormData();
    body.set('chat_id', ORDERS_GROUP_ID);
    body.set('parse_mode', 'HTML');
    body.set('caption', parent ? `Чек до замовлення #${row.id}\n\n${summary}` : appendOrderShipmentStatus(summary));
    if (parent) body.set('reply_parameters', JSON.stringify({ message_id: parent, allow_sending_without_reply: true }));
    else body.set('reply_markup', JSON.stringify(orderShipmentMarkup(row.id)));
    body.set(method === 'sendPhoto' ? 'photo' : 'document',
      new Blob([contents], { type: metadata.type || 'application/octet-stream' }),
      metadata.name || 'receipt');
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', body, signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (response.ok && result.ok) return result.result;
      console.warn('order-retry-telegram-error', { order: row.id, method, status: response.status });
    } catch (error) {
      console.warn('order-retry-network-error', { order: row.id, method, reason: String(error) });
    }
  }
  throw new Error('order-retry-delivery-failed');
}

export async function sendOrderPrints(db,token,id,order){
  if(!order.printKey)return;
  const plates=order.items.filter(item=>item.id==='custom-plate'||item.id==='storm-custom-plate');
  for(const [index,item] of plates.entries()){
    const {results}=await db.prepare('SELECT data,sent FROM owner_order_print_parts WHERE job=? AND design=? ORDER BY part').bind(order.printKey,index).all();
    if(!results.length)throw Error('Missing print parts');
    if(results[0].sent)continue;
    const body=new FormData();
    body.set('chat_id',ORDERS_GROUP_ID);
    body.set('caption',[
      (item.id==='storm-custom-plate'?'Щиток Storm':'Табличка')+' · замовлення #'+id+' · '+item.qty+' шт.',
      item.config.number+' '+item.config.nick, item.config.font+' / '+item.config.nickFont,
      order.fullName,order.phone,order.npBranch
    ].join('\n'));
    body.set('document',new Blob(results.map(r=>new Uint8Array(r.data)),{type:'model/3mf'}),'Alexov-'+id+'-'+(index+1)+'.3mf');
    const response=await fetch('https://api.telegram.org/bot'+token+'/sendDocument',{method:'POST',body,signal:AbortSignal.timeout(20000)});
    if(!response.ok||!(await response.json()).ok)throw Error('Print delivery failed');
    await db.prepare('UPDATE owner_order_print_parts SET sent=1 WHERE job=? AND design=?').bind(order.printKey,index).run();
  }
}

export async function retryFailedShopOrders(env) {
  if (!env.DB || !env.BOT_TOKEN) return;
  const now = Math.floor(Date.now() / 1000);
  const { results } = await env.DB.prepare(`SELECT id FROM shop_orders
    WHERE delivery_status IN ('failed','message_only') AND delivery_attempts<3 AND delivery_retry_at<=?
    ORDER BY id LIMIT 3`).bind(now).all();
  for (const { id } of results) {
    const claimed = await env.DB.prepare(`UPDATE shop_orders
      SET delivery_attempts=delivery_attempts+1,delivery_retry_at=?
      WHERE id=? AND delivery_status IN ('failed','message_only') AND delivery_attempts<3 AND delivery_retry_at<=?
      RETURNING id,customer_id,telegram_id,order_details,receipt_data,receipt_metadata,telegram_file_id,telegram_message_id,telegram_chat_id`)
      .bind(now + 300, id, now).first();
    if (!claimed) continue;
    try {
      const order=JSON.parse(claimed.order_details);
      const parent = String(claimed.telegram_chat_id) === ORDERS_GROUP_ID && claimed.telegram_message_id;
      const priorReceipt = parent && claimed.telegram_file_id;
      const message=priorReceipt ? {
        message_id:claimed.telegram_message_id,chat:{id:claimed.telegram_chat_id},document:{file_id:claimed.telegram_file_id}
      } : await sendReceipt(env.BOT_TOKEN,claimed);
      await sendOrderPrints(env.DB,env.BOT_TOKEN,id,order);
      await env.DB.prepare(`UPDATE shop_orders
        SET delivery_status='sent',telegram_message_id=?,telegram_chat_id=?,telegram_file_id=?
        WHERE id=? AND delivery_status IN ('failed','message_only')`)
        .bind(parent || message.message_id, String(message.chat.id),
          message.document?.file_id || message.photo?.at(-1)?.file_id || null, id).run();
    } catch (error) {
      console.warn('order-retry-failed', { order: id, reason: String(error) });
      await env.DB.prepare(`UPDATE shop_orders SET delivery_status='failed',delivery_retry_at=?
        WHERE id=? AND delivery_status IN ('failed','message_only')`).bind(now + 3600, id).run();
    }
  }
}
