CREATE TABLE IF NOT EXISTS december_entries (
  entry_number INTEGER PRIMARY KEY,
  telegram_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('new', 'returning')),
  registered_at TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  jet_balance INTEGER NOT NULL,
  active_role_id TEXT,
  roles TEXT NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL
);
