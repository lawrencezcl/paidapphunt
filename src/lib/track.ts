/**
 * PaidAppHunt — fire-and-forget anonymous analytics client helpers.
 *
 * Every helper is best-effort: network failures, ad-blockers or missing
 * Functions never break the UI and never throw. The server stores only
 * truncated salted hashes of visitor attributes (no raw IP / UA), and
 * normalizes + redacts search queries before persistence.
 */

export interface ViewCounts {
  total: number;
  today: number;
}

export interface ViewCountsDetailed extends ViewCounts {
  uniqueVisitors: number;
  last7d?: number;
}

export type SearchClickKind = 'app' | 'teardown' | 'tag' | 'market';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const SESSION_PREFIX = 'pah_tv_';

function sessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function sessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // private mode / storage disabled — ignore
  }
}

async function postJson<T>(url: string, body: unknown, keepalive = false): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      keepalive,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function toCounts(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** GET /api/track/views?slug=… — current counters for one article. */
export async function fetchTeardownViews(slug: string): Promise<ViewCountsDetailed | null> {
  if (!SLUG_RE.test(slug)) return null;
  const data = await getJson<Record<string, unknown>>(
    `/api/track/views?slug=${encodeURIComponent(slug)}`,
  );
  if (!data || data.ok !== true) return null;
  return {
    total: toCounts(data.total),
    today: toCounts(data.today),
    uniqueVisitors: toCounts(data.uniqueVisitors),
    last7d: toCounts(data.last7d),
  };
}

/**
 * GET /api/track/views?slugs=a,b,c — batch counters for list pages
 * (max 50 slugs per request; silently returns {} on any failure).
 */
export async function fetchTeardownViewsBatch(
  slugs: string[],
): Promise<Record<string, ViewCountsDetailed>> {
  const clean = [...new Set(slugs.filter((s) => SLUG_RE.test(s)))].slice(0, 50);
  if (clean.length === 0) return {};
  const data = await getJson<{ ok?: boolean; items?: Record<string, Record<string, unknown>> }>(
    `/api/track/views?slugs=${encodeURIComponent(clean.join(','))}`,
  );
  if (!data || data.ok !== true || !data.items || typeof data.items !== 'object') return {};
  const out: Record<string, ViewCountsDetailed> = {};
  for (const [slug, item] of Object.entries(data.items)) {
    if (!item || typeof item !== 'object') continue;
    out[slug] = {
      total: toCounts(item.total),
      today: toCounts(item.today),
      uniqueVisitors: toCounts(item.uniqueVisitors),
      last7d: toCounts(item.last7d),
    };
  }
  return out;
}

/**
 * Record one teardown article view (deduplicated per browser session) and
 * report the fresh total/today counters. On repeat views within the same
 * session only the read-only GET is issued, so refreshing never inflates
 * counts while the UI still shows live totals.
 */
export async function trackTeardownView(
  slug: string,
  onCounts?: (counts: ViewCounts) => void,
): Promise<void> {
  if (!SLUG_RE.test(slug)) return;
  if (sessionGet(SESSION_PREFIX + slug) === '1') {
    const current = await fetchTeardownViews(slug);
    if (current) onCounts?.({ total: current.total, today: current.today });
    return;
  }
  const res = await postJson<{ ok?: boolean; total?: number; today?: number }>('/api/track/view', {
    slug,
    kind: 'teardown',
  });
  if (res && res.ok === true) {
    sessionSet(SESSION_PREFIX + slug, '1');
    onCounts?.({ total: toCounts(res.total), today: toCounts(res.today) });
  }
}

/** Log a search query for keyword analytics; resolves to the event id (or null). */
export async function logSearch(
  query: string,
  results: number,
  source = 'search',
): Promise<number | null> {
  const q = String(query || '').trim();
  if (q.length < 2) return null;
  const res = await postJson<{ ok?: boolean; id?: number }>('/api/search/log', {
    query: q.slice(0, 120),
    results: Math.max(0, Math.round(results)),
    source,
  });
  if (!res || res.ok !== true) return null;
  const id = Number(res.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Attribute a click on a search result (app / teardown / tag / market). */
export async function logSearchClick(args: {
  searchId: number | null;
  query: string;
  kind: SearchClickKind;
  targetId: string;
}): Promise<boolean> {
  if (!args.targetId) return false;
  const body: Record<string, unknown> = {
    query: String(args.query || '').trim().slice(0, 120),
    kind: args.kind,
    targetId: args.targetId,
  };
  if (args.searchId && args.searchId > 0) body.searchId = args.searchId;
  const res = await postJson<{ ok?: boolean }>('/api/search/click', body);
  return Boolean(res && res.ok === true);
}
