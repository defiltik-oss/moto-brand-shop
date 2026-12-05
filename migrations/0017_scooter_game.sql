CREATE TABLE IF NOT EXISTS scooter_players (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT 'Гравець',
  global_watts INTEGER NOT NULL DEFAULT 0 CHECK (global_watts >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  last_tuning_at INTEGER
);

CREATE TABLE IF NOT EXISTS scooter_chat_stats (
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES scooter_players(user_id),
  chat_watts INTEGER NOT NULL DEFAULT 0 CHECK (chat_watts >= 0),
  last_tuning_at INTEGER,
  last_change INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, user_id)
);
CREATE INDEX IF NOT EXISTS scooter_chat_top ON scooter_chat_stats(chat_id, chat_watts DESC, user_id);
CREATE INDEX IF NOT EXISTS scooter_global_top ON scooter_players(global_watts DESC, user_id);

-- Both writes occur in the same SQLite statement transaction. A losing tap
-- at zero Watts grants no global power and concurrent taps cannot double-pay.
CREATE TRIGGER IF NOT EXISTS scooter_tuning_global AFTER UPDATE OF last_tuning_at ON scooter_chat_stats
WHEN NEW.last_tuning_at IS NOT OLD.last_tuning_at
BEGIN
  UPDATE scooter_players SET global_watts=MAX(0,global_watts+NEW.last_change),
    last_tuning_at=NEW.last_tuning_at WHERE user_id=NEW.user_id;
END;

CREATE TABLE IF NOT EXISTS scooter_duels (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  challenger_id TEXT NOT NULL REFERENCES scooter_players(user_id),
  opponent_id TEXT NOT NULL REFERENCES scooter_players(user_id),
  stake INTEGER NOT NULL CHECK (stake BETWEEN 1 AND 10000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','declined')),
  winner_id TEXT,
  expires_at INTEGER NOT NULL,
  resolved_at INTEGER,
  CHECK (challenger_id <> opponent_id)
);
CREATE INDEX IF NOT EXISTS scooter_duels_pending ON scooter_duels(chat_id, status, expires_at);

-- A guarded UPDATE of one duel resolves the wager at most once. A trigger
-- transfers Watts and records results in the same atomic SQLite transaction.
CREATE TRIGGER IF NOT EXISTS scooter_duel_resolved AFTER UPDATE OF status ON scooter_duels
WHEN OLD.status='pending' AND NEW.status='resolved'
BEGIN
  UPDATE scooter_chat_stats SET chat_watts=chat_watts-NEW.stake
    WHERE chat_id=NEW.chat_id AND user_id=CASE WHEN NEW.winner_id=NEW.challenger_id THEN NEW.opponent_id ELSE NEW.challenger_id END;
  UPDATE scooter_chat_stats SET chat_watts=chat_watts+NEW.stake
    WHERE chat_id=NEW.chat_id AND user_id=NEW.winner_id;
  UPDATE scooter_players SET global_watts=MAX(0,global_watts-NEW.stake),losses=losses+1
    WHERE user_id=CASE WHEN NEW.winner_id=NEW.challenger_id THEN NEW.opponent_id ELSE NEW.challenger_id END;
  UPDATE scooter_players SET global_watts=global_watts+NEW.stake,wins=wins+1
    WHERE user_id=NEW.winner_id;
END;
