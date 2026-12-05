CREATE INDEX IF NOT EXISTS shop_orders_ip_recent ON shop_orders(ip_hash, created_at);
CREATE INDEX IF NOT EXISTS shop_orders_telegram_recent ON shop_orders(telegram_id, created_at);
