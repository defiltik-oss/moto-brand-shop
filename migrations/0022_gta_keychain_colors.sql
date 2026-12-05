-- Add distinct, selectable product photos without queuing another broadcast.
-- Safe to run again: both variants are upserted by their (product_id, id) keys.
UPDATE products SET details=json_set(details, '$.gallery', json_array(
  '/images/products/alexov-street-team-gta-keychain.png',
  '/images/products/alexov-street-team-gta-keychain-white.png'
)) WHERE id='alexov-gta-keychain';

INSERT INTO product_variants(product_id,id,position,details)
SELECT 'alexov-gta-keychain','black',0,json_object(
  'id','black','nameUk','Чорний','nameEn','Black','colorCode','#111111',
  'image','/images/products/alexov-street-team-gta-keychain.png',
  'photos',json_array('/images/products/alexov-street-team-gta-keychain.png')
)
WHERE EXISTS(SELECT 1 FROM products WHERE id='alexov-gta-keychain')
ON CONFLICT(product_id,id) DO UPDATE SET position=excluded.position,details=excluded.details;

INSERT INTO product_variants(product_id,id,position,details)
SELECT 'alexov-gta-keychain','white',1,json_object(
  'id','white','nameUk','Білий','nameEn','White','colorCode','#f5f5f0',
  'image','/images/products/alexov-street-team-gta-keychain-white.png',
  'photos',json_array('/images/products/alexov-street-team-gta-keychain-white.png')
)
WHERE EXISTS(SELECT 1 FROM products WHERE id='alexov-gta-keychain')
ON CONFLICT(product_id,id) DO UPDATE SET position=excluded.position,details=excluded.details;
