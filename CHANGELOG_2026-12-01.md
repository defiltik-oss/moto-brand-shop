# Alexov Shop News · 1 грудня 2026

Для публікації з кореня репозиторію запустіть `node scripts/publish-changelog.mjs`. Команда використовує `BOT_TOKEN` зі змінних середовища або з локального `.env`. Щоб переглянути HTML без відправлення, додайте `--dry-run`.

Для публікації через Telegram Bot API скопіюйте вміст блока нижче в `text` методу `sendMessage` та задайте `parse_mode: HTML`. Для ручної публікації в Telegram Desktop вставте текст без тегів і застосуйте формат розгортаної цитати до кожного блоку деталей.

```html
<b>❄️ Alexov Shop News · 1 грудня 2026 / December 1, 2026</b>

🇺🇦 <b>Коротко.</b> У Shop стартує зимовий сезон і грудневий розіграш. У тестовій версії — майстерня табличок із 2D за замовчуванням, таймер і рулетка. У Mod — українське меню, інструменти для Telegram Business і підготовлений Docker-запуск.

<blockquote expandable><b>🇺🇦 [UA] Деталі оновлення</b>

<b>Alexov Shop</b>
<b>Додано</b>
• Зимове оформлення, сніг на картці таблички й анімоване привітання бота з гірляндою.
• Окрема груднева база. Підтверджений вхід у публічний магазин реєструє учасника один раз. Період — з 1 грудня до 00:00 1 січня за Києвом.

<b>Змінено</b>
• Кубок біля налаштувань відкриває рейтинг. Ролі та баланс JET доступні в профілі. Власника прибрано з рейтингу.
• Відеодобірка показує п’ять найновіших випусків.

<b>Прибрано</b>
• Посилання на гру з навігації магазину.

<b>Виправлено</b>
• Рекламний /start відповідає навіть при збої обліку запусків. Якщо GIF недоступна, бот надсилає статичний банер або текст.

<b>У тестовій версії</b>
• Табличка відкривається в 2D. Перегляд у 3D завантажується за запитом і підхоплює той самий макет. Актуальний дизайн передається в замовлення для формування 3MF.
• Олівець у профілі відкриває фони, рамки, ефекти й панелі. Таймер відраховує час до Нового року. Після 00:00 за Києвом замочок змінюється на «Крутити». Прокрут у прев’ю має тестовий статус.

<b>Alexov Mod</b>
<b>Додано</b>
• Telegram Business / Secretary Mode. Бот відстежує підключення, відключення й зміни прав. Українське меню має банери, підказки та стан режимів чату.
• Текстові режими .flip, .glitch, .cat, .kawaii, .yan і .caps. Команди .off та .reset вимикають текстові ефекти. .voice керує обробкою голосових.
• .mute і .unmute, таймер муту та кнопка зняття в картці. Сповіщення про редагування й видалення, підтримка фото, відео, голосових і GIF. Доступні вкладення можна зберігати локально.

<b>Підготовлено</b>
• Docker-конфігурацію для Linux і постійний диск для SQLite та медіа. Хмарний запуск готується.</blockquote>

🇬🇧 <b>At a glance.</b> Shop opens its winter season and December giveaway. The preview includes a 2D-first plate studio, countdown and prize wheel. Mod adds a Ukrainian menu and Telegram Business tools, with Docker setup ready.

<blockquote expandable><b>🇬🇧 [EN] Release details</b>

<b>Alexov Shop</b>
<b>Added</b>
• Winter styling, snowfall on the custom plate card and an animated bot welcome with holiday lights.
• A dedicated December database. A verified visit to the public shop enters each user once. Entries run from December 1 until January 1 at midnight Kyiv time.

<b>Changed</b>
• The trophy next to Settings opens the leaderboard. Roles and the JET balance are in the profile. The owner is excluded from the rankings.
• The video shelf shows the five latest episodes.

<b>Removed</b>
• Game links from the shop navigation.

<b>Fixed</b>
• Campaign /start links still get a reply if launch tracking fails. The bot falls back to a still image or text if the GIF is unavailable.

<b>In preview</b>
• The plate opens in 2D. Optional 3D loads on demand and uses the same design. Checkout uses the current design to produce the order’s 3MF file.
• The profile pencil opens backgrounds, frames, effects and panels. The New Year countdown unlocks Spin at midnight Kyiv time. Preview spins are for testing.

<b>Alexov Mod</b>
<b>Added</b>
• Telegram Business / Secretary Mode tracks connections, disconnections and permission changes. The Ukrainian menu includes banners, help and chat mode status.
• Text modes .flip, .glitch, .cat, .kawaii, .yan and .caps. Use .off or .reset to stop text effects. .voice manages voice processing.
• .mute and .unmute, timed mutes and an Unmute button. Edit and deletion alerts cover photos, videos, voice messages and GIFs. Available attachments can be saved locally.

<b>Deployment prep</b>
• Linux Docker setup with persistent storage for SQLite and media. Cloud rollout is pending.</blockquote>

<a href="https://t.me/Alexov_Shop_bot">🛍 Alexov Shop</a> · <a href="https://t.me/Alexov_Shop_News">📣 Alexov Shop News</a>
```
