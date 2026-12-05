UPDATE products
SET details = json_set(details,
  '$.image', '/images/products/fardriver-black-angle-clean.webp',
  '$.gallery', json_array('/images/products/fardriver-black-angle-clean.webp',
                          '/images/products/fardriver-white-angle-clean.webp'))
WHERE id = 'fardriver-keychain'
  AND json_extract(details, '$.image') IN (
    '/images/products/fardriver-black.webp',
    '/images/products/fardriver-black-angle.webp'
  );

UPDATE product_variants
SET details = json_set(details,
  '$.image', '/images/products/fardriver-' || id || '-angle-clean.webp',
  '$.photos', json_array(
    '/images/products/fardriver-' || id || '-angle-clean.webp',
    '/images/products/fardriver-' || id || '-pins-clean.webp',
    '/images/products/fardriver-' || id || '-ribs-clean.webp',
    '/images/products/fardriver-' || id || '-side-clean.webp'
  ))
WHERE product_id = 'fardriver-keychain' AND id IN ('black', 'white')
  AND json_extract(details, '$.image') IN (
    '/images/products/fardriver-' || id || '.webp',
    '/images/products/fardriver-' || id || '-angle.webp'
  );
