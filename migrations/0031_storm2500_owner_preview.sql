INSERT OR IGNORE INTO products (id, details, hidden)
VALUES ('storm2500-preview', json_object(
  'id', 'storm2500-preview',
  'title', 'Щиток Corso Storm 2500',
  'titleUk', 'Щиток Corso Storm 2500',
  'titleEn', 'Corso Storm 2500 front plate',
  'categoryUk', 'АКСЕСУАРИ • ЩИТОК',
  'categoryEn', 'ACCESSORIES • SHIELD',
  'descriptionUk', 'Готовий щиток із номером 7 у чорному або білому кольорі. Для свого номера обери кастом.',
  'descriptionEn', 'Ready-made number 7 plate in black or white. Choose custom to add your own number.',
  'image', '/images/products/storm2500-black.png',
  'gallery', json_array('/images/products/storm2500-black.png', '/images/products/storm2500-white.png'),
  'price', 300,
  'priceUah', '300',
  'managed', json('true'),
  'inStock', json('true'),
  'statusType', 'in_stock',
  'statusBadgeUk', 'В наявності',
  'statusBadgeEn', 'In stock',
  'buttonTextUk', 'Замовити',
  'buttonTextEn', 'Order',
  'buttonAction', 'order'
), 1);

INSERT OR IGNORE INTO product_variants (product_id, id, position, details)
SELECT 'storm2500-preview', 'black', 0, json_object(
  'id', 'black', 'nameUk', 'Чорний', 'nameEn', 'Black', 'colorCode', '#191a1e',
  'image', '/images/products/storm2500-black.png',
  'photos', json_array('/images/products/storm2500-black.png')
)
WHERE EXISTS (SELECT 1 FROM products WHERE id = 'storm2500-preview');

INSERT OR IGNORE INTO product_variants (product_id, id, position, details)
SELECT 'storm2500-preview', 'white', 1, json_object(
  'id', 'white', 'nameUk', 'Білий', 'nameEn', 'White', 'colorCode', '#efeff1',
  'image', '/images/products/storm2500-white.png',
  'photos', json_array('/images/products/storm2500-white.png')
)
WHERE EXISTS (SELECT 1 FROM products WHERE id = 'storm2500-preview');
