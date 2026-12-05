INSERT OR IGNORE INTO products (id, details, hidden) VALUES ('wish02pro-mount-preview', '{"id":"wish02pro-mount-preview","title":"Кріплення дисплея Wish 02 Pro","titleUk":"Кріплення дисплея Wish 02 Pro","titleEn":"Wish 02 Pro display mount","categoryUk":"АКСЕСУАРИ • КРІПЛЕННЯ","categoryEn":"ACCESSORIES • MOUNT","descriptionUk":"Кріплення дисплея Wish 02 Pro. Обери чорний або білий колір і переглянь деталі з різних ракурсів.","descriptionEn":"Display mount for the Wish 02 Pro. Available in black or white, with photos from multiple angles.","image":"/images/products/wish02pro-mount-black.png","gallery":["/images/products/wish02pro-mount-black.png","/images/products/wish02pro-mount-white.png"],"price":400,"priceUah":"400","managed":true,"inStock":true,"statusType":"in_stock","statusBadgeUk":"В наявності","statusBadgeEn":"In stock","buttonTextUk":"Замовити","buttonTextEn":"Order","buttonAction":"order"}', 1);

INSERT OR IGNORE INTO product_variants (product_id, id, position, details)
VALUES ('wish02pro-mount-preview', 'black', 0, '{"id":"black","nameUk":"Чорний","nameEn":"Black","colorCode":"#191a1e","image":"/images/products/wish02pro-mount-black.png","photos":["/images/products/wish02pro-mount-black.png","/images/products/wish02pro-mount-black-angle.png","/images/products/wish02pro-mount-black-back.png"]}');
INSERT OR IGNORE INTO product_variants (product_id, id, position, details)
VALUES ('wish02pro-mount-preview', 'white', 1, '{"id":"white","nameUk":"Білий","nameEn":"White","colorCode":"#efeff1","image":"/images/products/wish02pro-mount-white.png","photos":["/images/products/wish02pro-mount-white.png","/images/products/wish02pro-mount-white-angle.png","/images/products/wish02pro-mount-white-back.png"]}');

UPDATE products SET details = json_set(details,
  '$.descriptionUk', 'Готовий щиток із номером 7 у чорному або білому кольорі. Також підходить для Wish 02 Pro. Для свого номера обери кастом.',
  '$.descriptionEn', 'Ready-made number 7 plate in black or white. Also fits the Wish 02 Pro. Choose custom to add your own number.')
WHERE id = 'storm2500-preview';

UPDATE product_variants SET details = json_set(details, '$.photos', json_array('/images/products/storm2500-black.png', '/images/products/storm2500-black-angle.png'))
WHERE product_id = 'storm2500-preview' AND id = 'black' AND json_extract(details, '$.image') = '/images/products/storm2500-black.png';
UPDATE product_variants SET details = json_set(details, '$.photos', json_array('/images/products/storm2500-white.png', '/images/products/storm2500-white-angle.png'))
WHERE product_id = 'storm2500-preview' AND id = 'white' AND json_extract(details, '$.image') = '/images/products/storm2500-white.png';
