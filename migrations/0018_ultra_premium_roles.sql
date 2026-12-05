-- Separate IDs preserve the earlier LEGEND role and existing purchases.
-- The existing role purchase trigger enforces the JET price and ownership.
INSERT OR IGNORE INTO shop_roles
  (id, name, price, description, icon, badge_start, badge_mid, badge_end, rarity)
VALUES
  ('role-legend-100k', 'Legend', 100000, 'Легендарна роль для райдерів', 'L', '#4f248c', '#ba61fa', '#7fe6ff', 'mythic'),
  ('role-overlord-250k', 'Overlord', 250000, 'Володар стантових заїздів', 'O', '#18386f', '#3099e9', '#d4efff', 'divine'),
  ('role-immortal-500k', 'Immortal', 500000, 'Незгасна енергія райдера', 'I', '#4b165e', '#e04db8', '#a3f5ed', 'divine'),
  ('role-god-1m', 'God', 1000000, 'Найвища роль Alexov Shop', 'G', '#503014', '#dba741', '#fff3ad', 'divine');
