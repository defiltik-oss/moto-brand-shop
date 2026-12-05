UPDATE products
SET hidden = CASE WHEN json_extract(details, '$.previewHidden') = 1 THEN 1 ELSE 0 END,
    details = json_remove(details, '$.previewHidden')
WHERE id IN ('wish02pro-mount-preview', 'storm2500-preview') AND hidden = 1
  AND NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'wish_storm_catalog_published');

INSERT OR IGNORE INTO app_settings (key, value) VALUES ('wish_storm_catalog_published', '1');
