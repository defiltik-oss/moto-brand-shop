# Alexov Shop

Astro storefront and Telegram Mini App backed by Cloudflare Pages and D1.

Run `npm ci` and `npm run build` to build the project into `dist/`.

## Відновлення збірки

- Встановіть залежності командою `npm ci`. Базову збірку можна перевірити командою `npm run build`.
- Для повної зимової збірки потрібні файли з каталогу `manufacturing/`, які зберігаються у приватній резервній копії. З ними виконайте `npm run build:holiday-release` або `npm run build:owner-preview`.
- Для робочого розгортання відновіть прив’язки Cloudflare D1 та змінні середовища в налаштуваннях Cloudflare. Файли конфігурації Wrangler і міграції містяться в репозиторії. Значення токенів і робочі дані клієнтів зберігаються окремо.
