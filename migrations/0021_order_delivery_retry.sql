-- Retry failed order notifications without creating duplicate shop orders.
ALTER TABLE shop_orders ADD COLUMN delivery_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shop_orders ADD COLUMN delivery_retry_at INTEGER NOT NULL DEFAULT 0;
