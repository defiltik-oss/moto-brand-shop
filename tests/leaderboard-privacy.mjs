import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = readFileSync('public/_worker.js', 'utf8')
  .replace('./subscriber-cache.mjs', pathToFileURL('public/subscriber-cache.mjs').href)
  .replace('./scooter-game.mjs', pathToFileURL('public/scooter-game.mjs').href)
  .replace('./product-broadcast.mjs', pathToFileURL('public/product-broadcast.mjs').href)
  + '\nexport { toPublicLeaderboardEntry, orderCaption };';
const { toPublicLeaderboardEntry, orderCaption } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const entry = toPublicLeaderboardEntry({
  telegram_id: '123456789', username: 'private_handle', first_name: 'Олена @private_handle', last_name: 'Коваль',
  tokens: 55, level: 2, xp: 25, roles: 'RIDER', tags: '', rewards: '[]', created_at: '2026-11-16T00:00:00Z',
}, 0);
assert.equal(entry.firstName, 'Олена');
assert.equal(entry.lastName, 'Коваль');
assert.equal(entry.rank, 1);
assert.equal('username' in entry, false);
assert.equal('telegram_id' in entry, false);
assert.equal('id' in entry, false);
assert.doesNotMatch(JSON.stringify(entry), /private_handle|123456789|tg:\/\/user\?id=/);
assert.equal(toPublicLeaderboardEntry({telegram_id:'42',username:'secret_handle',first_name:'@secret_handle'},1).firstName,'Гравець');
const caption = orderCaption(1, 2, '123456789', {
  productTitle: 'Шолом', color: '', size: '', qty: '1', totalAmount: '100',
  fullName: 'Олена', phone: '+380123456789', npBranch: '1',
});
assert.match(caption, /123456789/);
assert.doesNotMatch(caption, /Username|tg:\/\/user\?id=|https:\/\/t\.me\/private_handle/);
console.log('PASS: public leaderboard exposes display name without handles or Telegram IDs');
