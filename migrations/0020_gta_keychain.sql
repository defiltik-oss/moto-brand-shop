-- Execute once, after 0019, the site photo, and the broadcast worker are live.
INSERT INTO products(id, details, hidden)
VALUES (
  'alexov-gta-keychain',
  json_object(
    'id', 'alexov-gta-keychain',
    'title', 'Брелок Alexov Street Team GTA Edition',
    'titleUk', 'Брелок Alexov Street Team GTA Edition',
    'titleEn', 'Alexov Street Team GTA Edition Keychain',
    'categoryUk', 'АКСЕСУАРИ • GTA EDITION',
    'categoryEn', 'ACCESSORIES • GTA EDITION',
    'descriptionUk', 'Стильний фірмовий брелок у стилістиці GTA Edition для твого байка, самоката чи ключів. Надійний матеріал, крутий дизайн від Alexov Street Team.',
    'descriptionEn', 'A stylish Alexov Street Team GTA Edition keychain for your bike, scooter or keys. Durable material and a distinctive Alexov Street Team design.',
    'price', 70,
    'priceUah', '70',
    'gallery', json_array('/images/products/alexov-street-team-gta-keychain.png'),
    'image', '/images/products/alexov-street-team-gta-keychain.png',
    'managed', json('true'),
    'inStock', json('true'),
    'statusType', 'in_stock',
    'statusBadgeUk', 'В наявності',
    'statusBadgeEn', 'In stock',
    'buttonTextUk', 'Замовити',
    'buttonTextEn', 'Order',
    'buttonAction', 'order'
  ),
  0
);

INSERT INTO product_broadcasts(product_id, kind, details)
SELECT id, 'new', json_object(
  'id', id,
  'titleUk', json_extract(details, '$.titleUk'),
  'descriptionUk', json_extract(details, '$.descriptionUk'),
  'price', json_extract(details, '$.price'),
  'image', json_extract(details, '$.image'),
  'variants', json('[]')
) FROM products WHERE id = 'alexov-gta-keychain';

INSERT INTO product_broadcast_recipients(broadcast_id, telegram_id)
SELECT (SELECT id FROM product_broadcasts
        WHERE product_id = 'alexov-gta-keychain' ORDER BY id DESC LIMIT 1),
       telegram_id
FROM users
WHERE telegram_id GLOB '[0-9]*'
  AND length(telegram_id) BETWEEN 1 AND 20;
