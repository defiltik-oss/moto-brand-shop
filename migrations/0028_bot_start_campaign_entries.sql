CREATE TABLE IF NOT EXISTS bot_start_campaign_entries (
  campaign TEXT NOT NULL,
  telegram_id TEXT NOT NULL,
  first_started_at INTEGER NOT NULL,
  PRIMARY KEY (campaign, telegram_id)
);
