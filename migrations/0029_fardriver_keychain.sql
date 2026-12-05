INSERT OR IGNORE INTO products(id, details, hidden)
VALUES ('fardriver-keychain', json_object(
  'id', 'fardriver-keychain',
  'title', 'Брелок «FarDriver»',
  'titleUk', 'Брелок «FarDriver»',
  'titleEn', 'FarDriver keychain',
  'categoryUk', 'АКСЕСУАРИ • БРЕЛОКИ',
  'categoryEn', 'ACCESSORIES • KEYCHAINS',
  'descriptionUk', 'Брелок у формі контролера FarDriver. У чорному та білому кольорах. Для ключів, рюкзака або як подарунок власнику електропроєкту.',
  'descriptionEn', 'A keychain shaped like a FarDriver controller. Available in black and white. For your keys or backpack, or as a gift for an electric build owner.',
  'image', '/images/products/fardriver-black.webp',
  'gallery', json_array('/images/products/fardriver-black.webp', '/images/products/fardriver-white.webp'),
  'price', 130,
  'priceUah', '130',
  'managed', json('true'),
  'inStock', json('true'),
  'statusType', 'in_stock',
  'statusBadgeUk', 'В наявності',
  'statusBadgeEn', 'In stock',
  'buttonTextUk', 'Замовити',
  'buttonTextEn', 'Order',
  'buttonAction', 'order'
), 0);

WITH colors(id, position, name_uk, name_en, color_code) AS (
  VALUES ('black', 0, 'Чорний', 'Black', '#111111'),
         ('white', 1, 'Білий', 'White', '#f5f5f0')
)
INSERT INTO product_variants(product_id, id, position, details)
SELECT 'fardriver-keychain', id, position, json_object(
  'id', id,
  'nameUk', name_uk,
  'nameEn', name_en,
  'colorCode', color_code,
  'image', '/images/products/fardriver-' || id || '.webp',
  'photos', json_array('/images/products/fardriver-' || id || '.webp')
)
FROM colors
WHERE EXISTS (SELECT 1 FROM products WHERE id = 'fardriver-keychain')
ON CONFLICT(product_id, id) DO NOTHING;
