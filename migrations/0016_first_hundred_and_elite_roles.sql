-- Immutable membership order: existing users are ordered by registration time,
-- then rowid for ties. New accounts only receive the next available ordinal.
CREATE TABLE first_hundred_members (
  telegram_id TEXT PRIMARY KEY,
  ordinal INTEGER NOT NULL UNIQUE CHECK (ordinal BETWEEN 1 AND 100)
);

INSERT INTO first_hundred_members (telegram_id, ordinal)
SELECT telegram_id, ordinal FROM (
  SELECT telegram_id,
    ROW_NUMBER() OVER (ORDER BY julianday(created_at) ASC, rowid ASC) AS ordinal
  FROM users
) WHERE ordinal <= 100;

CREATE TRIGGER first_hundred_on_signup AFTER INSERT ON users
WHEN COALESCE((SELECT MAX(ordinal) FROM first_hundred_members), 0) < 100
BEGIN
  INSERT INTO first_hundred_members (telegram_id, ordinal)
  VALUES (NEW.telegram_id, COALESCE((SELECT MAX(ordinal) FROM first_hundred_members), 0) + 1);
END;

CREATE TRIGGER first_hundred_xp AFTER INSERT ON first_hundred_members BEGIN
  INSERT OR IGNORE INTO achievement_xp_grants (telegram_id, achievement_id)
  VALUES (NEW.telegram_id, 'top-100');
END;

INSERT OR IGNORE INTO achievement_xp_grants (telegram_id, achievement_id)
SELECT telegram_id, 'top-100' FROM first_hundred_members;

-- The existing role purchase guard and debit triggers enforce balance atomically.
INSERT OR IGNORE INTO shop_roles
  (id, name, price, description, icon, badge_start, badge_mid, badge_end, rarity)
VALUES
  ('role-obsidian-vault', 'OBSIDIAN VAULT', 5000, 'Elite collection', '◆', '#111827', '#374151', '#94a3b8', 'legendary'),
  ('role-ice-crown', 'ICE CROWN', 10000, 'Elite collection', '✦', '#103b53', '#2a82a4', '#a9e7fa', 'mythic'),
  ('role-phantom-core', 'PHANTOM CORE', 25000, 'Elite collection', '◇', '#241440', '#67459b', '#c8a4f1', 'mythic'),
  ('role-white-noise', 'WHITE NOISE', 50000, 'Elite collection', '✧', '#344256', '#7c8ca4', '#edf4ff', 'divine'),
  ('role-eternal-axis', 'ETERNAL AXIS', 100000, 'Elite collection', '✶', '#283257', '#436b9a', '#deebff', 'divine');
