import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampDays,
  ensureAnalyticsTables,
  isValidAppId,
  isValidSlug,
  json,
  normalizeSearchQuery,
  readJsonBody,
  safeReferrerHost,
  sanitizeClickKind,
  sanitizeCountry,
  sanitizeTargetId,
  sha256Short,
  utcDay,
  utcDayOffset,
  visitorHash,
  type AnalyticsEnv,
  type D1DatabaseLike,
} from './analytics';
import { onRequestPost as trackViewPost, onRequestGet as trackViewGet } from '../api/track/view';
import { onRequestGet as trackViewsGet } from '../api/track/views';
import { onRequestPost as searchLogPost, onRequestGet as searchLogGet } from '../api/search/log';
import { onRequestPost as searchClickPost, onRequestGet as searchClickGet } from '../api/search/click';
import { onRequestGet as analyticsOverviewGet } from '../api/analytics/overview';

interface MockCall {
  sql: string;
  binds: unknown[];
}

function createMockDb(handler: (sql: string, binds: unknown[]) => unknown = () => null) {
  const calls: MockCall[] = [];
  const db = {
    calls,
    prepare(sql: string) {
      let binds: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          binds = values;
          return stmt;
        },
        async first<T>() {
          calls.push({ sql, binds });
          return (handler(sql, binds) ?? null) as T | null;
        },
        async all<T>() {
          calls.push({ sql, binds });
          const res = handler(sql, binds);
          return { results: (Array.isArray(res) ? res : []) as T[] };
        },
        async run() {
          calls.push({ sql, binds });
          return { success: true, meta: {} };
        },
      };
      return stmt;
    },
  };
  return db;
}

function asDb(db: ReturnType<typeof createMockDb>): D1DatabaseLike {
  return db as unknown as D1DatabaseLike;
}

function postJson(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('https://paidapphunt.com/api/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// Pure helper tests
// ---------------------------------------------------------------------------

test('normalizeSearchQuery trims, lowercases, redacts PII and caps length', () => {
  assert.equal(normalizeSearchQuery('  Hello   World  '), 'hello world');
  assert.equal(normalizeSearchQuery('a'), '');
  assert.equal(normalizeSearchQuery('   '), '');
  assert.equal(normalizeSearchQuery('!!!'), '');
  assert.equal(normalizeSearchQuery(123), '');
  assert.equal(normalizeSearchQuery('test@example.com'), '#email');
  assert.equal(normalizeSearchQuery('call +86 138 0000 0000 now'), 'call #digits now');
  assert.equal(normalizeSearchQuery('<b>Notes</b>'), 'notes');
  assert.equal(normalizeSearchQuery('Notes\u0000\u001fApp'), 'notes app');
  const long = normalizeSearchQuery('a'.repeat(200));
  assert.equal(long.length, 64);
});

test('sanitizers validate slugs, app ids, click kinds and targets', () => {
  assert.equal(isValidSlug('things-3'), true);
  assert.equal(isValidSlug('Things 3'), false);
  assert.equal(isValidSlug(''), false);
  assert.equal(isValidSlug(null), false);
  assert.equal(isValidAppId('904237743'), true);
  assert.equal(isValidAppId('abc'), false);
  assert.equal(isValidAppId('12'), false);

  assert.equal(sanitizeClickKind('app'), 'app');
  assert.equal(sanitizeClickKind('teardown'), 'teardown');
  assert.equal(sanitizeClickKind('tag'), 'tag');
  assert.equal(sanitizeClickKind('market'), 'market');
  assert.equal(sanitizeClickKind('other'), null);
  assert.equal(sanitizeClickKind(5), null);

  assert.equal(sanitizeTargetId('app', ' 904237743 '), '904237743');
  assert.equal(sanitizeTargetId('app', 'abc'), null);
  assert.equal(sanitizeTargetId('market', 'US'), 'us');
  assert.equal(sanitizeTargetId('market', 'usa'), null);
  assert.equal(sanitizeTargetId('teardown', 'Things-3'), 'things-3');
  assert.equal(sanitizeTargetId('teardown', 'things 3'), null);
  assert.equal(sanitizeTargetId('tag', 'topic-buyout'), 'topic-buyout');
  assert.equal(sanitizeTargetId('tag', 'x'.repeat(81)), null);
});

test('safeReferrerHost extracts a clean hostname only', () => {
  assert.equal(safeReferrerHost('https://www.google.com/search?q=paid'), 'google.com');
  assert.equal(safeReferrerHost('https://paidapphunt.com/teardown/things-3/'), 'paidapphunt.com');
  assert.equal(safeReferrerHost(''), '');
  assert.equal(safeReferrerHost(null), '');
  assert.equal(safeReferrerHost('not a url'), '');
  assert.equal(safeReferrerHost('javascript:alert(1)'), '');
});

test('sanitizeCountry and clampDays behave defensively', () => {
  assert.equal(sanitizeCountry('us'), 'US');
  assert.equal(sanitizeCountry('jp'), 'JP');
  assert.equal(sanitizeCountry('usa'), '');
  assert.equal(sanitizeCountry(null), '');

  assert.equal(clampDays('7'), 7);
  assert.equal(clampDays('0'), 1);
  assert.equal(clampDays('999'), 90);
  assert.equal(clampDays('abc'), 30);
  assert.equal(clampDays(null, 14), 14);
  assert.equal(clampDays('12.6'), 13);
});

test('sha256Short is deterministic, truncated hex and utcDay helpers are UTC-based', async () => {
  const a = await sha256Short('paidapphunt');
  const b = await sha256Short('paidapphunt');
  const c = await sha256Short('paidapphunt!');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{24}$/);
  assert.equal((await sha256Short('x', 4)).length, 8);

  const ref = new Date('2026-12-26T23:30:00.000Z');
  assert.equal(utcDay(ref), '2026-12-26');
  assert.equal(utcDayOffset(1, ref), '2026-12-25');
  assert.equal(utcDayOffset(0, ref), '2026-12-26');
  assert.equal(utcDayOffset(30, ref), '2026-11-26');
});

test('json() and readJsonBody() enforce content type, shape and size limits', async () => {
  const res = json({ ok: true, n: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { ok: true, n: 1 });
  assert.equal(json({ ok: false }, 429).status, 429);

  const good = new Request('https://paidapphunt.com/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ a: 1 }),
  });
  assert.deepEqual(await readJsonBody(good), { a: 1 });

  const wrongType = new Request('https://paidapphunt.com/x', {
    method: 'POST',
    headers: { 'content-type': 'text/plain' },
    body: '{"a":1}',
  });
  assert.equal(await readJsonBody(wrongType), null);

  const arrayBody = postJson([1, 2, 3]);
  assert.equal(await readJsonBody(arrayBody), null);

  const tooBig = postJson({ q: 'x'.repeat(5000) });
  assert.equal(await readJsonBody(tooBig), null);
});

test('visitorHash never stores raw IP/UA and is stable per header set', async () => {
  const mk = (ip: string, ua: string) =>
    new Request('https://paidapphunt.com/api/track/view', {
      headers: { 'cf-connecting-ip': ip, 'user-agent': ua },
    });
  const env: AnalyticsEnv = { ANALYTICS_SALT: 'unit-test-salt' };
  const h1 = await visitorHash(mk('203.0.113.9', 'Mozilla/5.0 Test'), env);
  const h2 = await visitorHash(mk('203.0.113.9', 'Mozilla/5.0 Test'), env);
  const h3 = await visitorHash(mk('203.0.113.10', 'Mozilla/5.0 Test'), env);
  assert.match(h1, /^[0-9a-f]{24}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(!h1.includes('203.0.113.9'));
});

test('ensureAnalyticsTables lazily creates the 3 tables and indexes once per db', async () => {
  const db = createMockDb();
  await ensureAnalyticsTables(asDb(db));
  const creates = db.calls.filter((c) => c.sql.startsWith('CREATE TABLE'));
  assert.equal(creates.length, 3);
  assert.ok(creates.some((c) => c.sql.includes('page_views')));
  assert.ok(creates.some((c) => c.sql.includes('search_events')));
  assert.ok(creates.some((c) => c.sql.includes('search_clicks')));
  const countAfterFirst = db.calls.length;
  await ensureAnalyticsTables(asDb(db));
  assert.equal(db.calls.length, countAfterFirst);
});

// ---------------------------------------------------------------------------
// API handler tests with an in-memory mock D1
// ---------------------------------------------------------------------------

test('POST /api/track/view records a hashed teardown view and returns counters', async () => {
  const db = createMockDb((sql) => {
    if (sql.includes('SELECT COUNT(*) AS cnt FROM page_views')) return { cnt: 0 };
    if (sql.includes('AS total') && sql.includes('FROM page_views WHERE kind')) {
      return { total: 3, today: 1 };
    }
    return null;
  });
  const res = await trackViewPost({
    request: postJson(
      { slug: 'things-3' },
      {
        referer: 'https://www.google.com/search?q=things',
        'cf-ipcountry': 'jp',
        'cf-connecting-ip': '198.51.100.7',
        'user-agent': 'UnitTest/1.0',
      },
    ),
    env: { DB: asDb(db) },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, slug: 'things-3', total: 3, today: 1 });

  const insert = db.calls.find((c) => c.sql.startsWith('INSERT INTO page_views'));
  assert.ok(insert, 'expected page_views insert');
  assert.equal(insert!.binds[1], 'teardown');
  assert.equal(insert!.binds[2], 'things-3');
  assert.match(String(insert!.binds[3]), /^[0-9a-f]{24}$/);
  assert.equal(insert!.binds[4], 'google.com');
  assert.equal(insert!.binds[5], 'JP');
  assert.ok(!insert!.binds.includes('198.51.100.7'));

  // De-dup cap reached: no insert, still returns counters
  const capped = createMockDb((sql) => {
    if (sql.includes('SELECT COUNT(*) AS cnt FROM page_views')) return { cnt: 5 };
    if (sql.includes('AS total') && sql.includes('FROM page_views WHERE kind')) {
      return { total: 9, today: 2 };
    }
    return null;
  });
  const res2 = await trackViewPost({
    request: postJson({ slug: 'things-3' }),
    env: { DB: asDb(capped) },
  });
  assert.equal(res2.status, 200);
  assert.equal(capped.calls.some((c) => c.sql.startsWith('INSERT INTO page_views')), false);
  assert.deepEqual(await res2.json(), { ok: true, slug: 'things-3', total: 9, today: 2 });

  // Validation and error paths
  const badSlug = await trackViewPost({
    request: postJson({ slug: 'Not A Slug' }),
    env: { DB: asDb(createMockDb()) },
  });
  assert.equal(badSlug.status, 400);
  assert.equal((await badSlug.json()).error, 'INVALID_SLUG');

  const badJson = await trackViewPost({
    request: new Request('https://paidapphunt.com/api/track/view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{oops',
    }),
    env: { DB: asDb(createMockDb()) },
  });
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error, 'INVALID_JSON');

  const noDb = await trackViewPost({ request: postJson({ slug: 'things-3' }), env: {} });
  assert.equal(noDb.status, 503);
  assert.equal((await noDb.json()).error, 'DB_NOT_CONFIGURED');

  const getRes = await trackViewGet();
  assert.equal(getRes.status, 405);
});

test('GET /api/track/views serves single, batch and top-window queries', async () => {
  const db = createMockDb((sql) => {
    if (sql.includes("WHERE kind = 'teardown' AND slug = ?1")) {
      return { total: 10, uniq: 4, today: 2, last7d: 6, last30d: 9 };
    }
    if (sql.includes('GROUP BY slug') && sql.includes(' IN (')) {
      return [{ slug: 'things-3', total: 5, uniq: 2, last7d: 3, today: 1 }];
    }
    if (sql.includes('ORDER BY total DESC')) {
      return [{ slug: 'things-3', total: 8, uniq: 3, today: 1 }];
    }
    return null;
  });
  const env = { DB: asDb(db) };

  const single = await trackViewsGet({
    request: new Request('https://paidapphunt.com/api/track/views?slug=things-3'),
    env,
  });
  assert.equal(single.status, 200);
  assert.deepEqual(await single.json(), {
    ok: true,
    slug: 'things-3',
    total: 10,
    uniqueVisitors: 4,
    today: 2,
    last7d: 6,
    last30d: 9,
  });

  const batch = await trackViewsGet({
    request: new Request('https://paidapphunt.com/api/track/views?slugs=things-3,ableton-note'),
    env,
  });
  assert.equal(batch.status, 200);
  assert.deepEqual(await batch.json(), {
    ok: true,
    items: { 'things-3': { total: 5, uniqueVisitors: 2, today: 1, last7d: 3 } },
  });

  const top = await trackViewsGet({
    request: new Request('https://paidapphunt.com/api/track/views?top=5&days=7'),
    env,
  });
  assert.equal(top.status, 200);
  assert.deepEqual(await top.json(), {
    ok: true,
    days: 7,
    items: [{ slug: 'things-3', total: 8, uniqueVisitors: 3, today: 1 }],
  });

  const badSlug = await trackViewsGet({
    request: new Request('https://paidapphunt.com/api/track/views?slug=!!!'),
    env,
  });
  assert.equal(badSlug.status, 400);
  assert.equal((await badSlug.json()).error, 'INVALID_SLUG');
});

test('POST /api/search/log normalizes queries, enforces rate limit and returns event ids', async () => {
  const db = createMockDb((sql) => {
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM search_events')) return { cnt: 0 };
    if (sql.startsWith('INSERT INTO search_events')) return { id: 42 };
    return null;
  });
  const env = { DB: asDb(db) };

  const ok = await searchLogPost({
    request: postJson({ query: '  Things   3 ', results: 4 }),
    env,
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, id: 42 });
  const insert = db.calls.find((c) => c.sql.startsWith('INSERT INTO search_events'));
  assert.ok(insert);
  assert.equal(insert!.binds[0], 'things 3');
  assert.equal(insert!.binds[2], 4);
  assert.equal(insert!.binds[3], 'search');

  // Redaction of emails before persistence
  const emailDb = createMockDb((sql) => {
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM search_events')) return { cnt: 0 };
    if (sql.startsWith('INSERT INTO search_events')) return { id: 7 };
    return null;
  });
  const emailRes = await searchLogPost({
    request: postJson({ query: 'Someone@Example.com', results: 0 }),
    env: { DB: asDb(emailDb) },
  });
  assert.deepEqual(await emailRes.json(), { ok: true, id: 7 });
  const emailInsert = emailDb.calls.find((c) => c.sql.startsWith('INSERT INTO search_events'));
  assert.equal(emailInsert!.binds[0], '#email');

  // Too-short / unusable queries are silently skipped without touching D1
  const skipDb = createMockDb();
  const skipped = await searchLogPost({
    request: postJson({ query: 'a', results: 0 }),
    env: { DB: asDb(skipDb) },
  });
  assert.equal(skipped.status, 200);
  assert.deepEqual(await skipped.json(), { ok: true, skipped: true });
  assert.equal(skipDb.calls.some((c) => c.sql.startsWith('INSERT')), false);

  // Rate limit (80 / hour)
  const limitedDb = createMockDb((sql) => {
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM search_events')) return { cnt: 80 };
    return null;
  });
  const limited = await searchLogPost({
    request: postJson({ query: 'notes', results: 1 }),
    env: { DB: asDb(limitedDb) },
  });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error, 'RATE_LIMITED');

  assert.equal((await searchLogGet()).status, 405);
});

test('POST /api/search/click validates kind/target and stores normalized attribution', async () => {
  const db = createMockDb();
  const env = { DB: asDb(db) };

  const ok = await searchClickPost({
    request: postJson({ searchId: 42, query: 'Things', kind: 'app', targetId: '904237743' }),
    env,
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  const insert = db.calls.find((c) => c.sql.startsWith('INSERT INTO search_clicks'));
  assert.ok(insert);
  assert.deepEqual(insert!.binds.slice(0, 4), [42, 'things', 'app', '904237743']);

  const badKind = await searchClickPost({
    request: postJson({ query: 'x', kind: 'bogus', targetId: '1' }),
    env,
  });
  assert.equal(badKind.status, 400);
  assert.equal((await badKind.json()).error, 'INVALID_KIND');

  const badTarget = await searchClickPost({
    request: postJson({ query: 'x', kind: 'app', targetId: 'not-an-id' }),
    env,
  });
  assert.equal(badTarget.status, 400);
  assert.equal((await badTarget.json()).error, 'INVALID_TARGET');

  assert.equal((await searchClickGet()).status, 405);
});

function overviewHandler(sql: string) {
  if (sql.includes('COUNT(DISTINCT slug)')) return { c: 12 };
  if (sql.includes('SELECT day, COUNT(*) AS views')) return [{ day: utcDay(), views: 5, uniq: 2 }];
  if (sql.includes('SELECT day, COUNT(*) AS c FROM search_events')) return [{ day: utcDay(), c: 4 }];
  if (sql.includes('FROM search_events') && sql.includes('AND result_count = 0') && sql.includes('GROUP BY query_norm')) {
    return [{ q: 'zero-term', sample: 'Zero Term', cnt: 2 }];
  }
  if (sql.includes('FROM search_events') && sql.includes('GROUP BY query_norm') && sql.includes('LIMIT 20')) {
    return [{ q: 'things', sample: 'Things', cnt: 5, zero: 0 }];
  }
  if (sql.includes('FROM search_clicks') && sql.includes('GROUP BY query_norm')) {
    return [{ q: 'things', c: 1 }];
  }
  if (sql.includes('FROM search_clicks') && sql.includes('GROUP BY target_kind')) {
    return [{ kind: 'teardown', id: 'things-3', cnt: 3 }];
  }
  if (sql.includes('FROM search_clicks WHERE day >= ?1')) return { c: 3 };
  if (sql.includes('FROM search_events') && sql.includes('WHERE day >= ?1')) {
    return { total: 15, uniq: 6, zero: 2 };
  }
  if (sql.includes('FROM search_events')) return { total: 40, uniq: 12, zero: 5 };
  if (sql.includes('WHERE created_at >= ?1')) return { c: 5 };
  if (sql.includes('WHERE kind = ') && sql.includes('GROUP BY slug')) {
    return [{ slug: 'things-3', total: 50, uniq: 20, period: 12, today: 3 }];
  }
  if (sql.includes('FROM page_views WHERE day >= ?1')) return { total: 20, uniq: 7 };
  if (sql.includes('FROM page_views')) return { total: 100, uniq: 30 };
  return null;
}

test('GET /api/analytics/overview aggregates views, daily series and search keywords', async () => {
  const db = createMockDb((sql) => overviewHandler(sql));
  const res = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview?days=30'),
    env: { DB: asDb(db) },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.days, 30);
  assert.equal(body.range.end, utcDay());
  assert.equal(body.range.start, utcDayOffset(29));

  assert.deepEqual(body.views, {
    total: 100,
    uniqueVisitors: 30,
    last24h: 5,
    period: 20,
    periodUnique: 7,
    trackedArticles: 12,
  });
  assert.deepEqual(body.articles, [
    { slug: 'things-3', total: 50, uniqueVisitors: 20, period: 12, today: 3 },
  ]);
  assert.equal(body.daily.length, 30);
  assert.equal(body.daily[0].day, utcDayOffset(29));
  assert.deepEqual(body.daily[body.daily.length - 1], {
    day: utcDay(),
    views: 5,
    unique: 2,
    searches: 4,
  });

  assert.equal(body.search.total, 40);
  assert.equal(body.search.uniqueQueries, 12);
  assert.equal(body.search.zeroResultTotal, 5);
  assert.equal(body.search.period, 15);
  assert.equal(body.search.periodUniqueQueries, 6);
  assert.equal(body.search.periodZeroResult, 2);
  assert.equal(body.search.clicks, 3);
  assert.equal(body.search.ctr, 20);
  assert.deepEqual(body.search.topQueries, [
    { query: 'Things', normalized: 'things', count: 5, zeroCount: 0, clicks: 1, ctr: 20 },
  ]);
  assert.deepEqual(body.search.zeroQueries, [
    { query: 'Zero Term', normalized: 'zero-term', count: 2 },
  ]);
  assert.deepEqual(body.search.topClicks, [{ kind: 'teardown', id: 'things-3', count: 3 }]);
});

test('GET /api/analytics/overview clamps days, enforces optional token and handles errors', async () => {
  const db = createMockDb((sql) => overviewHandler(sql));
  const wide = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview?days=999'),
    env: { DB: asDb(db) },
  });
  const wideBody = await wide.json();
  assert.equal(wideBody.days, 90);
  assert.equal(wideBody.daily.length, 90);

  // Optional token protection
  const env: AnalyticsEnv = { DB: asDb(db), ANALYTICS_TOKEN: 'topsecret-token' };
  const denied = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview'),
    env,
  });
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).error, 'UNAUTHORIZED');

  const allowed = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview?days=7&token=topsecret-token'),
    env,
  });
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).days, 7);

  // Missing DB binding
  const noDb = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview'),
    env: {},
  });
  assert.equal(noDb.status, 503);

  // Storage failures bubble up as STORAGE_ERROR without leaking internals
  const broken = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          throw new Error('boom');
        },
        async all() {
          throw new Error('boom');
        },
        async run() {
          throw new Error('boom');
        },
      };
    },
  };
  const failed = await analyticsOverviewGet({
    request: new Request('https://paidapphunt.com/api/analytics/overview'),
    env: { DB: broken as unknown as D1DatabaseLike },
  });
  assert.equal(failed.status, 500);
  assert.equal((await failed.json()).error, 'STORAGE_ERROR');
});
