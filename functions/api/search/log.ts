import {
  ensureAnalyticsTables,
  json,
  MAX_QUERIES_PER_HOUR_PER_IP,
  normalizeSearchQuery,
  readJsonBody,
  utcDay,
  visitorHash,
  type AnalyticsEnv,
} from '../../_lib/analytics';

/**
 * POST /api/search/log
 * Body: { query: string, results: number, source?: string }
 * Logs a normalized, redacted search query for keyword analytics and returns
 * the event id so a later click can be attributed to it.
 */
export async function onRequestPost(context: { request: Request; env: AnalyticsEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);

  const payload = await readJsonBody(request);
  if (!payload) return json({ ok: false, error: 'INVALID_JSON' }, 400);

  const query = normalizeSearchQuery(payload.query);
  if (!query) return json({ ok: true, skipped: true });

  const resultsRaw = Number(payload.results);
  const results = Number.isFinite(resultsRaw) ? Math.min(100000, Math.max(0, Math.round(resultsRaw))) : 0;
  const source =
    typeof payload.source === 'string' && /^[a-z0-9_-]{1,24}$/.test(payload.source) ? payload.source : 'search';

  const day = utcDay();
  const nowIso = new Date().toISOString();
  const hash = await visitorHash(request, env);
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();

  try {
    await ensureAnalyticsTables(env.DB);

    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM search_events WHERE visitor_hash = ?1 AND created_at >= ?2',
    )
      .bind(hash, oneHourAgo)
      .first<{ cnt: number }>();
    if (Number(recent?.cnt ?? 0) >= MAX_QUERIES_PER_HOUR_PER_IP) {
      return json({ ok: false, error: 'RATE_LIMITED' }, 429);
    }

    const row = await env.DB.prepare(
      `INSERT INTO search_events (query, query_norm, result_count, source, visitor_hash, day, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
       RETURNING id`,
    )
      .bind(query.slice(0, 64), query, results, source, hash, day, nowIso)
      .first<{ id: number }>();

    return json({ ok: true, id: Number(row?.id ?? 0) });
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
