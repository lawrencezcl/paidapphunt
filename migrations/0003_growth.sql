-- PaidAppHunt Phase 2 growth schema: alert subscriptions + maker submissions
-- Additive only: does NOT drop or alter newsletter_subscribers or analytics tables.

CREATE TABLE IF NOT EXISTS alert_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('weekly', 'app', 'category')),
  scope_value TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'unsubscribed')),
  verify_token TEXT,
  unsub_token TEXT NOT NULL UNIQUE,
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_alert_subs_email_scope
  ON alert_subscriptions (email, scope_type, scope_value);

CREATE INDEX IF NOT EXISTS idx_alert_subs_ip_created
  ON alert_subscriptions (ip_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_alert_subs_scope_status
  ON alert_subscriptions (scope_type, scope_value, status);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id TEXT NOT NULL,
  app_url TEXT NOT NULL,
  maker_email TEXT NOT NULL,
  backlink_url TEXT,
  backlink_verified INTEGER NOT NULL DEFAULT 0,
  priority_tier TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  app_name TEXT,
  app_icon TEXT,
  app_genre TEXT,
  app_price TEXT,
  note TEXT,
  submit_ip_hash TEXT,
  created_at TEXT NOT NULL,
  last_checked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_submissions_ip_created
  ON submissions (submit_ip_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_submissions_store_created
  ON submissions (store_id, created_at);

CREATE INDEX IF NOT EXISTS idx_submissions_backlink_verified
  ON submissions (backlink_verified, status);
