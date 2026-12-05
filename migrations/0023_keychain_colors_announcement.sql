-- Announce the two keychain colors once. The recipients are unique per campaign.
INSERT INTO product_broadcasts(product_id,kind,details)
SELECT p.id,'new',json_object(
  'campaign','alexov-keychain-black-white-2026-11-18',
  'id',p.id,
  'titleUk',json_extract(p.details,'$.titleUk'),
  'descriptionUk',json_extract(p.details,'$.descriptionUk'),
  'price',json_extract(p.details,'$.price'),
  'image',json_extract(p.details,'$.image'),
  'variants',json((SELECT json_group_array(json_object(
    'id',v.id,'nameUk',json_extract(v.details,'$.nameUk')) ORDER BY v.position)
    FROM product_variants v WHERE v.product_id=p.id))
)
FROM products p
WHERE p.id='alexov-gta-keychain' AND p.hidden=0
  AND json_extract(p.details,'$.statusType')='in_stock'
  AND (SELECT COUNT(*) FROM product_variants v WHERE v.product_id=p.id AND v.id IN ('black','white'))=2
  AND NOT EXISTS (SELECT 1 FROM product_broadcasts b
    WHERE json_extract(b.details,'$.campaign')='alexov-keychain-black-white-2026-11-18');

INSERT OR IGNORE INTO product_broadcast_recipients(broadcast_id,telegram_id)
SELECT b.id,u.telegram_id FROM product_broadcasts b JOIN users u
WHERE json_extract(b.details,'$.campaign')='alexov-keychain-black-white-2026-11-18'
  AND u.telegram_id GLOB '[0-9]*' AND length(u.telegram_id) BETWEEN 1 AND 20;
