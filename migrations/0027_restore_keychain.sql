-- Restore the keychain if absent, preserving existing product and variant settings.
INSERT OR IGNORE INTO products(id, details, hidden)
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
    'price', 100,
    'priceUah', '100',
    'gallery', json_array('/images/products/gta-keychain-black-cutout.png', '/images/products/gta-keychain-white-cutout.png'),
    'image', '/images/products/gta-keychain-black-cutout.png',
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

INSERT INTO product_variants(product_id,id,position,details)
SELECT 'alexov-gta-keychain','black',0,json_object(
  'id','black','nameUk','Чорний','nameEn','Black','colorCode','#111111',
  'image','/images/products/gta-keychain-black-cutout.png',
  'photos',json_array('/images/products/gta-keychain-black-cutout.png')
)
WHERE EXISTS(SELECT 1 FROM products WHERE id='alexov-gta-keychain')
ON CONFLICT(product_id,id) DO NOTHING;

INSERT INTO product_variants(product_id,id,position,details)
SELECT 'alexov-gta-keychain','white',1,json_object(
  'id','white','nameUk','Білий','nameEn','White','colorCode','#f5f5f0',
  'image','/images/products/gta-keychain-white-cutout.png',
  'photos',json_array('/images/products/gta-keychain-white-cutout.png')
)
WHERE EXISTS(SELECT 1 FROM products WHERE id='alexov-gta-keychain')
ON CONFLICT(product_id,id) DO NOTHING;
