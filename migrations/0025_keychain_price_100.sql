UPDATE products
SET details = json_set(details, '$.price', 100, '$.priceUah', '100')
WHERE id = 'alexov-gta-keychain';
