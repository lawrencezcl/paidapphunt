import {
  ensureAnalyticsTables,
  isValidSlug,
  json,
  readJsonBody,
  safeReferrerHost,
  sanitizeCountry,
  utcDay,
  visitorHash,
  MAX_VIEWS_PER_SLUG_PER_DAY_PER_VISITOR,
  type AnalyticsEnv,
} from '../../_lib/analytics';

/**
 * POST /api/track/view
 * Body: { slug: string, kind?: 'teardown'|'page', path?: string }
 * Records an anonymous page view for a teardown article (or generic page)
 * and returns the article's current total / today counters.
 */
export async function onRequestPost(context: { request: Request; env: AnalyticsEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);

  const payload = await readJsonBody(request);
  if (!payload) return json({ ok: false, error: 'INVALID_JSON' }, 400);

  const slug = payload.slug;
  const kind = typeof payload.kind === 'string' && /^[a-z_]{2,16}$/.test(payload.kind) ? payload.kind : 'teardown';
  if (kind === 'teardown' && !isValidSlug(slug)) {
    return json({ ok: false, error: 'INVALID_SLUG' }, 400);
  }
  if (kind !== 'teardown' && typeof payload.path !== 'string') {
    return json({ ok: false, error: 'INVALID_PATH' }, 400);
  }
  const path =
    typeof payload.path === 'string' && payload.path.startsWith('/')
      ? payload.path.split('?')[0].slice(0, 160)
      : kind === 'teardown'
        ? `/teardown/${slug}/`
        : '/';
  const slugValue = typeof slug === 'string' && slug ? slug : null;

  const day = utcDay();
  const nowIso = new Date().toISOString();
  const hash = await visitorHash(request, env);
  const refHost = safeReferrerHost(request.headers.get('referer'));
  const country = sanitizeCountry(request.headers.get('cf-ipcountry'));

  try {
    await ensureAnalyticsTables(env.DB);

    // De-duplication cap: max N views per visitor per slug per day
    const seen = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM page_views WHERE visitor_hash = ?1 AND slug IS ?2 AND day = ?3',
    )
      .bind(hash, slugValue, day)
      .first<{ cnt: number }>();

    if (Number(seen?.cnt ?? 0) < MAX_VIEWS_PER_SLUG_PER_DAY_PER_VISITOR) {
      await env.DB.prepare(
        'INSERT INTO page_views (path, kind, slug, visitor_hash, referrer_host, country, day, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
      )
        .bind(path, kind, slugValue, hash, refHost, country, day, nowIso)
        .run();
    }

    if (!slugValue || kind !== 'teardown') {
      return json({ ok: true, recorded: true });
    }

    const stats = await env.DB.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN day = ?2 THEN 1 ELSE 0 END) AS today
       FROM page_views WHERE kind = 'teardown' AND slug = ?1`,
    )
      .bind(slugValue, day)
      .first<{ total: number; today: number | null }>();

    return json({
      ok: true,
      slug: slugValue,
      total: Number(stats?.total ?? 0),
      today: Number(stats?.today ?? 0),
    });
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
