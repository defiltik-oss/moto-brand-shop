import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {handleScooterGame} from '../public/scooter-game.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync('migrations/0017_scooter_game.sql','utf8'));
const db = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    const wrap = (args=[]) => ({
      bind: (...params) => wrap(params),
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({results:stmt.all(...args)}),
      run: async () => stmt.run(...args),
    });
    return wrap();
  },
  async batch(statements) {
    sqlite.exec('BEGIN');
    try { const result=[]; for(const statement of statements) result.push(await statement.run()); sqlite.exec('COMMIT'); return result; }
    catch(error) { sqlite.exec('ROLLBACK'); throw error; }
  },
};
const env = {DB:db,BOT_TOKEN:'testing'};
const sent=[];
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,options) => {
  sent.push({method:String(url).split('/').at(-1),body:JSON.parse(options.body)});
  return Response.json({ok:true,result:{message_id:55}});
};
const chat={id:-1004340867650,type:'supergroup'};
const alice={id:11,first_name:'Alice😀 @alice_private',username:'alice_private'};
const bob={id:22,first_name:'Bob',username:'bob_private'};
const msg=(text,from=alice,reply_to_message,where=chat)=>({message:{chat:where,text,from,reply_to_message}});
const watts=(id)=>sqlite.prepare('SELECT chat_watts FROM scooter_chat_stats WHERE chat_id=? AND user_id=?').get(String(chat.id),String(id)).chat_watts;
try {
  assert.equal(await handleScooterGame(msg('/tuning@AnotherBot'),env),false);
  assert.equal(await handleScooterGame(msg('/tuning',alice,null,{id:-1009,type:'supergroup'}),env),true);
  assert.equal(sent.length,0);
  await handleScooterGame(msg('/stats'),env);
  assert.equal(watts(alice.id),0,'a new player starts at zero watts');
  assert.match(sent.at(-1).body.text,/0\.00 кВт/);
  assert.equal(await handleScooterGame(msg('/tuning@Alexov_Shop_bot'),env),true);
  const tuned=watts(alice.id);
  assert.ok(tuned>=0 && tuned<=12);
  assert.equal(sqlite.prepare('SELECT global_watts FROM scooter_players WHERE user_id=?').get('11').global_watts,tuned);
  await handleScooterGame(msg('/tuning'),env);
  assert.equal(watts(alice.id),tuned,'cooldown cannot double-pay');
  assert.match(sent.at(-1).body.text,/наступна спроба буде доступна через/i);
  await handleScooterGame(msg('/stats@Alexov_Shop_bot'),env);
  assert.match(sent.at(-1).body.text,/Прогрес: \[[-#]{10}\]/);
  await handleScooterGame(msg('/setkw 11 +0.050',{id:5905168657,first_name:'Owner'}),env);
  assert.equal(watts(11),tuned+50);
  await handleScooterGame(msg('/setwatts 22 +50',{id:5905168657,first_name:'Owner'}),env);
  assert.equal(watts(22),50);
  await handleScooterGame(msg('/duel@Alexov_Shop_bot 10',alice,{from:bob}),env);
  const duel=sent.at(-1).body.reply_markup.inline_keyboard[0][0].callback_data;
  assert.match(duel,/^sg:a:/);
  const before=[watts(11),watts(22)];
  const callback=(from)=>({callback_query:{id:'callback-1',from,message:{chat,message_id:55},data:duel}});
  await handleScooterGame(callback({id:33}),env);
  assert.deepEqual([watts(11),watts(22)],before,'third party cannot accept');
  await handleScooterGame(callback(bob),env);
  assert.equal(watts(11)+watts(22),before[0]+before[1]);
  assert.equal(sqlite.prepare('SELECT SUM(wins) AS wins,SUM(losses) AS losses FROM scooter_players').get().wins,1);
  await handleScooterGame(callback(bob),env);
  assert.equal(sqlite.prepare('SELECT SUM(wins) AS wins FROM scooter_players').get().wins,1,'duplicate callback cannot settle twice');
  await handleScooterGame(msg('/top'),env);
  assert.match(sent.at(-1).body.text,/Найпотужніші самокати/);
  await handleScooterGame(msg('/global_top'),env);
  assert.match(sent.at(-1).body.text,/Загальний рейтинг/);
  const beforeGrant=watts(22);
  await handleScooterGame(msg('/setwatts 22 +50',{id:5905168657,first_name:'Owner'}),env);
  assert.equal(watts(22),beforeGrant+50);
  assert.equal(sqlite.prepare('SELECT first_name FROM scooter_players WHERE user_id=?').get('22').first_name,'Bob');
  assert.equal(sqlite.prepare('SELECT global_watts FROM scooter_players WHERE user_id=?').get('22').global_watts,watts(22));
  const sentCount=sent.length;
  await handleScooterGame(msg('/setwatts 22 999999',alice),env);
  assert.equal(sent.length,sentCount,'non-owner admin command ignored');
  await handleScooterGame(msg('/help'),env);
  assert.match(sent.at(-1).body.text,/Правила гри/);
  await handleScooterGame(msg('/stats',{id:44,username:'secret_handle'}),env);
  assert.match(sent.at(-1).body.text,/Гравець/);
  for (const item of sent) {
    for (const label of [item.body.text, ...((item.body.reply_markup?.inline_keyboard || []).flat().map(button=>button.text))]) {
      if (label) {
        assert.doesNotMatch(label,/\p{Extended_Pictographic}/u,'game messages and buttons contain no emoji');
        assert.doesNotMatch(label,/alice_private|bob_private|secret_handle|tg:\/\/user\?id=/,'no public names or chat links');
      }
    }
  }
  assert.equal(sqlite.prepare('SELECT username FROM scooter_players WHERE user_id=?').get('11').username,'');
  console.log('PASS: allowlist, tagged commands, cooldown, stats, duel ownership/idempotency and owner powers');
} finally { globalThis.fetch=originalFetch; sqlite.close(); }
