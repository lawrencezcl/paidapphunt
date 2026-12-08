-- PaidAppHunt Cloudflare D1 Initial Schema (Blueprint Chapter 5)

CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'ios',
  store_id TEXT NOT NULL,
  bundle_id TEXT,
  name TEXT NOT NULL,
  developer TEXT,
  icon_url TEXT,
  store_url TEXT,
  primary_genre TEXT,
  average_rating REAL,
  rating_count INTEGER,
  file_size_bytes INTEGER,
  release_date TEXT,
  current_version_release_date TEXT,
  monetization_type TEXT,
  solo_build_difficulty INTEGER,
  backend_dependency TEXT,
  estimated_mvp_weeks INTEGER,
  has_teardown INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_apps_filter
  ON apps (has_teardown, backend_dependency, solo_build_difficulty);

CREATE TABLE IF NOT EXISTS daily_rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id TEXT NOT NULL REFERENCES apps(id),
  country TEXT NOT NULL,
  chart_type TEXT NOT NULL,
  rank INTEGER NOT NULL,
  rank_delta INTEGER NOT NULL DEFAULT 0,
  price REAL DEFAULT 0,
  currency TEXT DEFAULT 'USD',
  formatted_price TEXT,
  snapshot_date TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_daily_rank
  ON daily_rankings (app_id, country, chart_type, snapshot_date);

CREATE INDEX IF NOT EXISTS idx_rankings_lookup
  ON daily_rankings (country, chart_type, snapshot_date, rank);

CREATE TABLE IF NOT EXISTS teardowns (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL UNIQUE REFERENCES apps(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  tldr_summary TEXT NOT NULL,
  target_persona TEXT,
  moat_type TEXT,
  pay_reason_tags_json TEXT NOT NULL,
  pain_points_json TEXT NOT NULL,
  tech_stack_json TEXT NOT NULL,
  r2_markdown_key TEXT NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  vote_worth_building INTEGER NOT NULL DEFAULT 0,
  vote_too_crowded INTEGER NOT NULL DEFAULT 0,
  vote_building_now INTEGER NOT NULL DEFAULT 0,
  published_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_teardowns_hot
  ON teardowns (vote_worth_building, view_count);

CREATE TABLE IF NOT EXISTS github_tools (
  repo_full_name TEXT PRIMARY KEY,
  html_url TEXT NOT NULL,
  description TEXT,
  stars INTEGER NOT NULL DEFAULT 0,
  recent_star_growth INTEGER DEFAULT 0,
  primary_language TEXT,
  category_tag TEXT NOT NULL,
  ai_indie_use_case TEXT,
  last_synced_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS newsletter_subscriptions (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  focus_countries_json TEXT DEFAULT '["us","jp"]',
  only_local_first_apps INTEGER DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teardown_votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teardown_id TEXT NOT NULL REFERENCES teardowns(id),
  user_id TEXT NOT NULL,
  vote_type TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_user_teardown_vote
  ON teardown_votes (teardown_id, user_id);
