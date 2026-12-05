UPDATE products
SET details = json_set(details,
  '$.title', 'Захисний чохол-бокс для екрана Wish 02 Pro',
  '$.titleUk', 'Захисний чохол-бокс для екрана Wish 02 Pro',
  '$.titleEn', 'Wish 02 Pro protective screen case',
  '$.descriptionUk', 'Захисний чохол-бокс для екрана Wish 02 Pro. Також підходить для Corso Storm 3000 і Corso Storm 2500. Доступний у чорному та білому кольорах.',
  '$.descriptionEn', 'A protective screen case for the Wish 02 Pro. Also fits the Corso Storm 3000 and Corso Storm 2500. Available in black and white.',
  '$.price', 200,
  '$.priceUah', '200')
WHERE id = 'wish02pro-display-case';
