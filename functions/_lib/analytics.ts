/**
 * PaidAppHunt — shared helpers for anonymous page-view & search analytics.
 *
 * Design constraints:
 *  - Zero PII: raw IPs / user agents are never stored. We store a truncated
 *    SHA-256 hash of `salt:ip:ua-prefix` used only for de-duplication.
 *  - Search queries are normalized (lowercased, collapsed whitespace) and
 *    redacted (emails / long digit runs) before persistence; max 64 chars.
 *  - Tables are created lazily with `CREATE TABLE IF NOT EXISTS` so the
 *    analytics stack works on a fresh D1 database without a manual migration
 *    (migrations/0002_analytics.sql mirrors the same schema for CLI users).
 */

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number; last_row_id?: number } }>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

export interface AnalyticsEnv {
  DB?: D1DatabaseLike;
  ANALYTICS_SALT?: string;
  ANALYTICS_TOKEN?: string;
}

export const MAX_QUERY_LEN = 64;
export const MAX_QUERIES_PER_HOUR_PER_IP = 80;
export const MAX_VIEWS_PER_SLUG_PER_DAY_PER_VISITOR = 5;

export function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function sha256Short(input: string, bytes = 12): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .slice(0, bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** UTC calendar day `YYYY-MM-DD` (analytics buckets are UTC to match cron). */
export function utcDay(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function utcDayOffset(daysAgo: number, from: Date = new Date()): string {
  return utcDay(new Date(from.getTime() - daysAgo * 86400000));
}

export function isValidSlug(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[a-z0-9][a-z0-9-]{0,80}$/.test(raw);
}

export function isValidAppId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^[0-9]{4,15}$/.test(raw);
}

export type SearchClickKind = 'app' | 'teardown' | 'tag' | 'market';
const CLICK_KINDS: ReadonlySet<string> = new Set(['app', 'teardown', 'tag', 'market']);

export function sanitizeClickKind(raw: unknown): SearchClickKind | null {
  return typeof raw === 'string' && CLICK_KINDS.has(raw) ? (raw as SearchClickKind) : null;
}

export function sanitizeTargetId(kind: SearchClickKind, raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (!v || v.length > 80) return null;
  if (kind === 'app') return /^[0-9]{4,15}$/.test(v) ? v : null;
  if (kind === 'market') return /^[a-z]{2}$/.test(v) ? v : null;
  return /^[a-z0-9][a-z0-9-]*$/.test(v) ? v : null;
}

/**
 * Normalize a raw search query for aggregation:
 *  - strip control chars, collapse whitespace, lowercase, cap at 64 chars
 *  - redact emails and long digit runs (phones / order numbers)
 * Returns '' for unusable inputs (< 2 chars, pure punctuation).
 */
export function normalizeSearchQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let q = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!q) return '';
  q = q
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '#email')
    .replace(/\+?\d[\d\s-]{6,}\d/g, '#digits')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LEN)
    .trim();
  if (q.length < 2) return '';
  if (!/[\p{L}\p{N}]/u.test(q)) return '';
  return q;
}

export function safeReferrerHost(referer: string | null): string {
  if (!referer) return '';
  try {
    const host = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host.length > 80) return '';
    return /^[a-z0-9.-]+$/.test(host) ? host : '';
  } catch {
    return '';
  }
}

export function sanitizeCountry(raw: string | null): string {
  if (!raw) return '';
  const cc = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(cc) ? cc : '';
}

export function clampDays(raw: unknown, fallback = 30): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(90, Math.max(1, Math.round(n)));
}

export async function visitorHash(request: Request, env: AnalyticsEnv): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const ua = (request.headers.get('user-agent') || '').slice(0, 80);
  const salt = env.ANALYTICS_SALT && env.ANALYTICS_SALT.length >= 8 ? env.ANALYTICS_SALT : 'paidapphunt-analytics-v1';
  return sha256Short(`pah-v1:${salt}:${ip}:${ua}`, 12);
}

export async function readJsonBody(request: Request, maxBytes = 4096): Promise<Record<string, unknown> | null> {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) return null;
  try {
    const raw = await request.text();
    if (raw.length > maxBytes) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS page_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    path TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'page',
    slug TEXT,
    visitor_hash TEXT NOT NULL,
    referrer_host TEXT,
    country TEXT,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pv_slug_day ON page_views(slug, day)`,
  `CREATE INDEX IF NOT EXISTS idx_pv_day ON page_views(day)`,
  `CREATE INDEX IF NOT EXISTS idx_pv_visitor_slug_day ON page_views(visitor_hash, slug, day)`,
  `CREATE TABLE IF NOT EXISTS search_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query TEXT NOT NULL,
    query_norm TEXT NOT NULL,
    result_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'search',
    visitor_hash TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_se_query_norm ON search_events(query_norm)`,
  `CREATE INDEX IF NOT EXISTS idx_se_day ON search_events(day)`,
  `CREATE INDEX IF NOT EXISTS idx_se_visitor_day ON search_events(visitor_hash, day)`,
  `CREATE TABLE IF NOT EXISTS search_clicks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    search_id INTEGER,
    query_norm TEXT NOT NULL,
    target_kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sc_day ON search_clicks(day)`,
  `CREATE INDEX IF NOT EXISTS idx_sc_query ON search_clicks(query_norm)`,
];

let schemaReady: Promise<void> | null = null;
let schemaDb: D1DatabaseLike | null = null;

/** Lazily create analytics tables once per isolate (idempotent). */
export function ensureAnalyticsTables(db: D1DatabaseLike): Promise<void> {
  if (schemaDb === db && schemaReady) return schemaReady;
  schemaDb = db;
  const run = async () => {
    for (const sql of SCHEMA_STATEMENTS) {
      await db.prepare(sql).run();
    }
  };
  schemaReady = run().catch((err) => {
    schemaReady = null;
    schemaDb = null;
    throw err;
  });
  return schemaReady;
}
