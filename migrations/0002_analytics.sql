-- PaidAppHunt analytics: anonymous page views + search keyword logging
-- Applied lazily by functions/_lib/analytics.ts (CREATE TABLE IF NOT EXISTS),
-- mirrored here for `wrangler d1 execute` workflows.

CREATE TABLE IF NOT EXISTS page_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'page',
  slug TEXT,
  visitor_hash TEXT NOT NULL,
  referrer_host TEXT,
  country TEXT,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pv_slug_day ON page_views(slug, day);
CREATE INDEX IF NOT EXISTS idx_pv_day ON page_views(day);
CREATE INDEX IF NOT EXISTS idx_pv_visitor_slug_day ON page_views(visitor_hash, slug, day);

CREATE TABLE IF NOT EXISTS search_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  query TEXT NOT NULL,
  query_norm TEXT NOT NULL,
  result_count INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'search',
  visitor_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_se_query_norm ON search_events(query_norm);
CREATE INDEX IF NOT EXISTS idx_se_day ON search_events(day);
CREATE INDEX IF NOT EXISTS idx_se_visitor_day ON search_events(visitor_hash, day);

CREATE TABLE IF NOT EXISTS search_clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  search_id INTEGER,
  query_norm TEXT NOT NULL,
  target_kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sc_day ON search_clicks(day);
CREATE INDEX IF NOT EXISTS idx_sc_query ON search_clicks(query_norm);
