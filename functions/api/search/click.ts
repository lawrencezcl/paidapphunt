import {
  ensureAnalyticsTables,
  json,
  normalizeSearchQuery,
  readJsonBody,
  sanitizeClickKind,
  sanitizeTargetId,
  utcDay,
  visitorHash,
  type AnalyticsEnv,
} from '../../_lib/analytics';

/**
 * POST /api/search/click
 * Body: { searchId?: number, query: string, kind: 'app'|'teardown'|'tag'|'market', targetId: string }
 * Records which result the visitor clicked after a search query.
 */
export async function onRequestPost(context: { request: Request; env: AnalyticsEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);

  const payload = await readJsonBody(request);
  if (!payload) return json({ ok: false, error: 'INVALID_JSON' }, 400);

  const kind = sanitizeClickKind(payload.kind);
  if (!kind) return json({ ok: false, error: 'INVALID_KIND' }, 400);
  const targetId = sanitizeTargetId(kind, payload.targetId);
  if (!targetId) return json({ ok: false, error: 'INVALID_TARGET' }, 400);

  const query = normalizeSearchQuery(payload.query);
  const searchIdRaw = Number(payload.searchId);
  const searchId = Number.isFinite(searchIdRaw) && searchIdRaw > 0 ? Math.round(searchIdRaw) : null;

  const day = utcDay();
  const nowIso = new Date().toISOString();
  const hash = await visitorHash(request, env);

  try {
    await ensureAnalyticsTables(env.DB);
    await env.DB.prepare(
      `INSERT INTO search_clicks (search_id, query_norm, target_kind, target_id, visitor_hash, day, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
      .bind(searchId, query || '(none)', kind, targetId, hash, day, nowIso)
      .run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
