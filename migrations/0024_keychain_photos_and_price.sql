UPDATE products
SET details = json_set(details,
  '$.price', 80,
  '$.priceUah', '80',
  '$.image', '/images/products/gta-keychain-black-cutout.png',
  '$.gallery', json_array(
    '/images/products/gta-keychain-black-cutout.png',
    '/images/products/gta-keychain-white-cutout.png'
  )
)
WHERE id = 'alexov-gta-keychain';

UPDATE product_variants
SET details = json_set(details,
  '$.image', '/images/products/gta-keychain-' || id || '-cutout.png',
  '$.photos', json_array('/images/products/gta-keychain-' || id || '-cutout.png')
)
WHERE product_id = 'alexov-gta-keychain' AND id IN ('black', 'white');
