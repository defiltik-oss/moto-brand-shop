-- Product announcements are queued at save time and delivered by the scheduled worker.
CREATE TABLE product_broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('new', 'restock')),
  details TEXT NOT NULL CHECK(json_valid(details)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT
);
CREATE TABLE product_broadcast_recipients (
  broadcast_id INTEGER NOT NULL REFERENCES product_broadcasts(id),
  telegram_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT,
  PRIMARY KEY (broadcast_id, telegram_id)
);
CREATE INDEX broadcast_pending ON product_broadcast_recipients(state, next_attempt_at, lease_until);
CREATE TABLE bot_product_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broadcast_id INTEGER NOT NULL REFERENCES product_broadcasts(id),
  telegram_id TEXT NOT NULL,
  variant_id TEXT NOT NULL DEFAULT '',
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  variant_name TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (broadcast_id, telegram_id)
);
