// After testing, enable the game in every group by changing this flag.
export const ALLOWED_GAME_CHATS = ['-1004340867650'];
export const ALLOW_ALL_CHATS = false;
const OWNER_ID = '5905168657';
const DAY = 86400;
const GAME_COMMANDS = new Set(['/tuning', '/duel', '/top', '/global_top', '/stats', '/help', '/setwatts', '/setkw']);
const successes = ['Перепаяв контролер', 'Встановив нові бугелі', 'Оновив прошивку мотора', 'Поставив кастомний захисний щиток'];
const failures = ['Пробив колесо', 'Згорів силовий ключ', 'Відійшов контакт акумулятора', 'Заклинив підшипник'];
const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const clean = (value, length = 60) => String(value || '')
  .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}<>\r\n]/gu, ' ')
  .replace(/@[a-z0-9_]{5,32}\b/gi, ' ')
  .trim().slice(0, length);
const html = (value) => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const person = (user) => html(clean(user?.first_name || user?.firstName) || 'Гравець');
// Store integer watts in D1; display kilowatts with enough precision to show a 1 W change.
const kw = (watts) => (Number(watts) / 1000).toFixed(3).replace(/0$/, '') + ' кВт';
const signedKw = (watts) => (watts > 0 ? '+' : watts < 0 ? '-' : '') + kw(Math.abs(watts));
const timer = (seconds) => `${Math.floor(seconds / 3600)} год ${Math.floor(seconds % 3600 / 60)} хв`;

async function api(token, method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: {'Content-Type':'application/json'}, body:JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(`Telegram ${method}: ${response.status}`);
  return result.result;
}
async function send(token, chatId, text, replyMarkup) {
  return api(token, 'sendMessage', {
    chat_id:chatId, text, parse_mode:'HTML', disable_web_page_preview:true,
    ...(replyMarkup ? {reply_markup:replyMarkup} : {}),
  });
}
async function enroll(db, chatId, user) {
  const id = String(user.id);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO scooter_players(user_id,first_name,global_watts) VALUES(?,?,0)')
      .bind(id, clean(user.first_name) || 'Гравець'),
    db.prepare('INSERT OR IGNORE INTO scooter_chat_stats(chat_id,user_id,chat_watts) VALUES(?,?,0)').bind(chatId,id),
  ]);
  if (user.first_name !== undefined) {
    await db.prepare('UPDATE scooter_players SET first_name=? WHERE user_id=?')
      .bind(clean(user.first_name) || 'Гравець',id).run();
  }
  return id;
}
const rank = (watts) => watts < 200 ? ['Новачок',200] : watts < 500 ? ['Стантрайдер',500]
  : watts < 1000 ? ['Прорайдер',1000] : ['Легенда',Math.ceil((watts+1)/500)*500];
const progress = (watts, next) => {
  const filled = Math.min(10,Math.floor(watts / next * 10));
  return `[${'#'.repeat(filled)}${'-'.repeat(10-filled)}]`;
};

async function gameMessage(message, env, command, args) {
  const db = env.DB;
  const token = env.BOT_TOKEN;
  const chatId = String(message.chat.id);
  const user = message.from;
  if (!db) return send(token,chatId,'Гра тимчасово недоступна: немає підключення до бази даних.');
  if (!user?.id || user.is_bot) return;
  const id = String(user.id);
  const now = Math.floor(Date.now()/1000);
  if (command === '/help') return send(token,chatId,
    '<b>Правила гри Alexov Shop</b>\n/tuning — налаштувати самокат раз на 24 години\n/duel [ставка] — викликати на заїзд відповіддю на повідомлення суперника; ставка за замовчуванням 0.01 кВт\n/top — десятка найпотужніших у цьому чаті\n/global_top — десятка найпотужніших у всіх чатах\n/stats — статистика самоката\n/help — правила гри\n\nКожен новий гравець починає з 0.00 кВт. Налаштування має 75% шанс додати від 0.001 до 0.012 кВт і 25% шанс втратити від 0.001 до 0.005 кВт. У заїзді переможець визначається випадково, кожен має шанс 50%. Ставку списують лише після прийняття заїзду.');
  if (command === '/top' || command === '/global_top') {
    const local = command === '/top';
    const result = await (local
      ? db.prepare(`SELECT p.user_id,p.first_name,s.chat_watts AS watts FROM scooter_chat_stats s
          JOIN scooter_players p ON p.user_id=s.user_id WHERE s.chat_id=? ORDER BY s.chat_watts DESC,s.user_id LIMIT 10`).bind(chatId)
      : db.prepare('SELECT user_id,first_name,global_watts AS watts FROM scooter_players ORDER BY global_watts DESC,user_id LIMIT 10'))
      .all();
    const items = result.results || [];
    return send(token,chatId,`<b>${local ? 'Найпотужніші самокати цього чату' : 'Загальний рейтинг самокатів'}</b>\n`
      + (items.length ? items.map((p,i)=>`${i+1}. ${person(p)} — <b>${kw(p.watts)}</b>`).join('\n') : 'Поки немає учасників. Спробуйте /tuning.'));
  }
  if (command === '/setwatts' || command === '/setkw') {
    if (id !== OWNER_ID) return;
    const reply = message.reply_to_message?.from;
    const targetId = reply?.id ? String(reply.id) : args[0];
    const raw = reply?.id ? args[0] : args[1];
    const isKw = command === '/setkw';
    const valid = isKw ? /^[+-]?\d{1,4}(?:\.\d{1,3})?$/.test(raw || '') : /^[+-]?\d{1,7}$/.test(raw || '');
    const amount = isKw ? Math.round(Number(raw)*1000) : Number(raw);
    if (!/^\d{1,18}$/.test(targetId || '') || !valid || !Number.isSafeInteger(amount) || Math.abs(amount)>1_000_000)
      return send(token,chatId,`Використовуйте ${command} 500 відповіддю на повідомлення гравця або ${command} ID 500. Зі знаком + або - значення зміниться відносно поточного. ${isKw ? 'Число задається у кВт, наприклад +0.015.' : 'Число задається у Вт, наприклад +15.'}`);
    await enroll(db,chatId,reply || {id:targetId});
    if (/^[+-]/.test(raw)) await db.batch([
      db.prepare('UPDATE scooter_chat_stats SET last_change=MAX(0,chat_watts+?)-chat_watts,chat_watts=MAX(0,chat_watts+?) WHERE chat_id=? AND user_id=?').bind(amount,amount,chatId,targetId),
      db.prepare('UPDATE scooter_players SET global_watts=MAX(0,global_watts+(SELECT last_change FROM scooter_chat_stats WHERE chat_id=? AND user_id=?)) WHERE user_id=?').bind(chatId,targetId,targetId),
    ]);
    else await db.batch([
      db.prepare('UPDATE scooter_chat_stats SET last_change=?-chat_watts,chat_watts=? WHERE chat_id=? AND user_id=?').bind(amount,amount,chatId,targetId),
      db.prepare('UPDATE scooter_players SET global_watts=MAX(0,global_watts+(SELECT last_change FROM scooter_chat_stats WHERE chat_id=? AND user_id=?)) WHERE user_id=?').bind(chatId,targetId,targetId),
    ]);
    const row = await db.prepare('SELECT chat_watts FROM scooter_chat_stats WHERE chat_id=? AND user_id=?').bind(chatId,targetId).first();
    return send(token,chatId,`Потужність гравця ${targetId} у цьому чаті: <b>${kw(row.chat_watts)}</b>.`);
  }
  await enroll(db,chatId,user);
  if (command === '/tuning') {
    const good = rand(100) < 75;
    const delta = good ? 1+rand(12) : -1-rand(5);
    const event = (good ? successes : failures)[rand(4)];
    const update = await db.prepare(`UPDATE scooter_chat_stats SET
      last_change=MAX(0,chat_watts+?)-chat_watts,
      chat_watts=MAX(0,chat_watts+?),last_tuning_at=?
      WHERE chat_id=? AND user_id=? AND (last_tuning_at IS NULL OR last_tuning_at<=?)
      RETURNING chat_watts,last_change,last_tuning_at`).bind(delta,delta,now,chatId,id,now-DAY).first();
    if (!update) {
      const state = await db.prepare('SELECT last_tuning_at FROM scooter_chat_stats WHERE chat_id=? AND user_id=?').bind(chatId,id).first();
      return send(token,chatId,`${person({...user,user_id:id})}, наступна спроба буде доступна через ${timer(Math.max(0,(state?.last_tuning_at || now)+DAY-now))}.`);
    }
    const place = await db.prepare(`SELECT COUNT(*)+1 AS place FROM scooter_chat_stats
      WHERE chat_id=? AND (chat_watts>? OR (chat_watts=? AND user_id<?))`).bind(chatId,update.chat_watts,update.chat_watts,id).first();
    return send(token,chatId,`${person({...user,user_id:id})}: ${event}.\nЗміна потужності: <b>${signedKw(update.last_change)}</b>. Поточна потужність: <b>${kw(update.chat_watts)}</b>. Місце в чаті: <b>${place.place}</b>.\nНаступна спроба буде доступна через 24 год.`);
  }
  if (command === '/stats') {
    const row = await db.prepare(`SELECT p.user_id,p.first_name,p.global_watts,p.wins,p.losses,
      s.chat_watts,s.last_tuning_at FROM scooter_players p JOIN scooter_chat_stats s ON s.user_id=p.user_id
      WHERE s.chat_id=? AND p.user_id=?`).bind(chatId,id).first();
    const [title,next] = rank(row.chat_watts);
    return send(token,chatId,`<b>${person(row)} — ${title}</b>\nПрогрес: ${progress(row.chat_watts,next)} ${kw(row.chat_watts)} / ${kw(next)}\nПотужність у цьому чаті: <b>${kw(row.chat_watts)}</b>\nЗагальна потужність: <b>${kw(row.global_watts)}</b>\nПеремоги: ${row.wins}. Поразки: ${row.losses}.`,
      {inline_keyboard:[[{text:'Відкрити Alexov Shop',url:'https://t.me/Alexov_Shop_bot?startapp'}]]});
  }
  if (command === '/duel') {
    const opponent = message.reply_to_message?.from;
    const stake = args[0] ? Number(args[0]) : 10;
    if (!opponent?.id || opponent.is_bot || String(opponent.id)===id)
      return send(token,chatId,'Надішліть /duel [ставка у Вт] у відповідь на повідомлення іншого гравця.');
    if (!/^\d{1,5}$/.test(args[0] || '10') || !Number.isInteger(stake) || stake<1 || stake>10000)
      return send(token,chatId,'Ставка має бути цілим числом від 1 до 10 000 Вт.');
    const opponentId = await enroll(db,chatId,opponent);
    const funds = await db.prepare('SELECT chat_watts FROM scooter_chat_stats WHERE chat_id=? AND user_id=?').bind(chatId,id).first();
    if (funds.chat_watts < stake) return send(token,chatId,'Недостатньо потужності для ставки.');
    const duelId = crypto.randomUUID();
    await db.prepare('INSERT INTO scooter_duels(id,chat_id,challenger_id,opponent_id,stake,expires_at) VALUES(?,?,?,?,?,?)')
      .bind(duelId,chatId,id,opponentId,stake,now+900).run();
    try {
      return await send(token,chatId,`${person({...user,user_id:id})} викликає ${person({...opponent,user_id:opponentId})} на заїзд.\nСтавка: <b>${kw(stake)}</b>. Суперник має 15 хв, щоб відповісти.`,
        {inline_keyboard:[[{text:'Прийняти заїзд',callback_data:`sg:a:${duelId}`},{text:'Відмовитися',callback_data:`sg:d:${duelId}`}]]});
    } catch (error) {
      await db.prepare('DELETE FROM scooter_duels WHERE id=? AND status=?').bind(duelId,'pending').run();
      throw error;
    }
  }
}

async function gameCallback(query, env) {
  const chat = query.message?.chat;
  const match = /^sg:([ad]):([a-f0-9-]{36})$/.exec(query.data || '');
  if (!match || !chat || !['group','supergroup'].includes(chat.type)) return;
  const chatId = String(chat.id);
  const token = env.BOT_TOKEN;
  const answer = (text) => api(token,'answerCallbackQuery',{callback_query_id:query.id,text,show_alert:false});
  if (!ALLOW_ALL_CHATS && !ALLOWED_GAME_CHATS.includes(chatId)) return answer('Гра доступна лише в тестовому чаті.');
  if (!env.DB) return answer('Гра тимчасово недоступна.');
  const duel = await env.DB.prepare('SELECT * FROM scooter_duels WHERE id=? AND chat_id=?').bind(match[2],chatId).first();
  if (!duel || duel.status !== 'pending' || duel.expires_at <= Math.floor(Date.now()/1000)) return answer('Заїзд уже завершено або час вийшов.');
  if (duel.opponent_id !== String(query.from?.id)) return answer('Відповісти на виклик може лише запрошений гравець.');
  const now = Math.floor(Date.now()/1000);
  let resolved;
  if (match[1] === 'd') resolved = await env.DB.prepare(`UPDATE scooter_duels SET status='declined',resolved_at=?
    WHERE id=? AND status='pending' AND opponent_id=? AND expires_at>? RETURNING id`)
    .bind(now,duel.id,duel.opponent_id,now).first();
  else {
    const winner = rand(2) ? duel.challenger_id : duel.opponent_id;
    resolved = await env.DB.prepare(`UPDATE scooter_duels SET status='resolved',winner_id=?,resolved_at=?
      WHERE id=? AND chat_id=? AND status='pending' AND opponent_id=? AND expires_at>?
      AND EXISTS(SELECT 1 FROM scooter_chat_stats WHERE chat_id=? AND user_id=? AND chat_watts>=?)
      AND EXISTS(SELECT 1 FROM scooter_chat_stats WHERE chat_id=? AND user_id=? AND chat_watts>=?)
      AND EXISTS(SELECT 1 FROM scooter_players WHERE user_id=? AND global_watts>=?)
      AND EXISTS(SELECT 1 FROM scooter_players WHERE user_id=? AND global_watts>=?)
      RETURNING winner_id,stake,challenger_id,opponent_id`).bind(winner,now,duel.id,chatId,duel.opponent_id,now,
      chatId,duel.challenger_id,duel.stake,chatId,duel.opponent_id,duel.stake,
      duel.challenger_id,duel.stake,duel.opponent_id,duel.stake).first();
  }
  if (!resolved) return answer('Заїзд уже завершено або одному з гравців бракує потужності для ставки.');
  await answer(match[1]==='d' ? 'Виклик відхилено.' : 'Заїзд завершено.');
  await api(token,'editMessageReplyMarkup',{chat_id:chat.id,message_id:query.message.message_id,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
  if (match[1]==='d') return send(token,chat.id,'Заїзд скасовано: суперник відмовився від виклику.');
  const player = await env.DB.prepare('SELECT user_id,first_name FROM scooter_players WHERE user_id=?').bind(resolved.winner_id).first();
  return send(token,chat.id,`Переможець: ${person(player)}. Отримано ${kw(resolved.stake)}. Суперник втратив ${kw(resolved.stake)}.`);
}

// Only game updates in a group are handled here; the shop bot remains independent.
export async function handleScooterGame(update, env) {
  const callback = update?.callback_query;
  if (callback?.data?.startsWith('sg:')) {
    await gameCallback(callback,env);
    return true;
  }
  const message = update?.message;
  if (!message || !['group','supergroup'].includes(message.chat?.type)) return false;
  const [raw,...args] = (message.text || '').trim().split(/\s+/);
  const match = /^(\/[a-z_]+)(?:@([a-z0-9_]+))?$/i.exec(raw || '');
  if (!match || !GAME_COMMANDS.has(match[1].toLowerCase()) ||
      (match[2] && match[2].toLowerCase() !== 'alexov_shop_bot')) return false;
  if (!ALLOW_ALL_CHATS && !ALLOWED_GAME_CHATS.includes(String(message.chat.id))) return true;
  await gameMessage(message,env,match[1].toLowerCase(),args);
  return true;
}
