import {
  clampDays,
  ensureAnalyticsTables,
  isValidSlug,
  json,
  utcDay,
  utcDayOffset,
  type AnalyticsEnv,
} from '../../_lib/analytics';

/**
 * GET /api/track/views
 *   ?slug=<slug>                -> single article counters
 *   ?slugs=a,b,c                 -> batch counters (max 50)
 *   ?top=10&days=30              -> top teardown articles by views in window
 */
export async function onRequestGet(context: { request: Request; env: AnalyticsEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);

  const url = new URL(request.url);
  const today = utcDay();
  const day7 = utcDayOffset(6);
  const day30 = utcDayOffset(29);

  try {
    await ensureAnalyticsTables(env.DB);

    const slug = url.searchParams.get('slug');
    if (slug) {
      if (!isValidSlug(slug)) return json({ ok: false, error: 'INVALID_SLUG' }, 400);
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS total,
                COUNT(DISTINCT visitor_hash) AS uniq,
                SUM(CASE WHEN day = ?2 THEN 1 ELSE 0 END) AS today,
                SUM(CASE WHEN day >= ?3 THEN 1 ELSE 0 END) AS last7d,
                SUM(CASE WHEN day >= ?4 THEN 1 ELSE 0 END) AS last30d
         FROM page_views WHERE kind = 'teardown' AND slug = ?1`,
      )
        .bind(slug, today, day7, day30)
        .first<Record<string, number | null>>();
      return json({
        ok: true,
        slug,
        total: Number(row?.total ?? 0),
        uniqueVisitors: Number(row?.uniq ?? 0),
        today: Number(row?.today ?? 0),
        last7d: Number(row?.last7d ?? 0),
        last30d: Number(row?.last30d ?? 0),
      });
    }

    const slugsParam = url.searchParams.get('slugs');
    if (slugsParam) {
      const slugs = [
        ...new Set(
          slugsParam
            .split(',')
            .map((s) => s.trim())
            .filter((s) => isValidSlug(s)),
        ),
      ].slice(0, 50);
      if (slugs.length === 0) return json({ ok: true, items: {} });
      const placeholders = slugs.map((_, i) => `?${i + 1}`).join(', ');
      const res = await env.DB.prepare(
        `SELECT slug,
                COUNT(*) AS total,
                COUNT(DISTINCT visitor_hash) AS uniq,
                SUM(CASE WHEN day >= ?${slugs.length + 1} THEN 1 ELSE 0 END) AS last7d,
                SUM(CASE WHEN day = ?${slugs.length + 2} THEN 1 ELSE 0 END) AS today
         FROM page_views
         WHERE kind = 'teardown' AND slug IN (${placeholders})
         GROUP BY slug`,
      )
        .bind(...slugs, day7, today)
        .all<Record<string, number | string | null>>();
      const items: Record<string, { total: number; uniqueVisitors: number; today: number; last7d: number }> = {};
      for (const row of res.results ?? []) {
        const s = String(row.slug ?? '');
        if (!s) continue;
        items[s] = {
          total: Number(row.total ?? 0),
          uniqueVisitors: Number(row.uniq ?? 0),
          today: Number(row.today ?? 0),
          last7d: Number(row.last7d ?? 0),
        };
      }
      return json({ ok: true, items });
    }

    const top = Math.min(50, Math.max(1, Number(url.searchParams.get('top')) || 10));
    const days = clampDays(url.searchParams.get('days'), 30);
    const start = utcDayOffset(days - 1);
    const res = await env.DB.prepare(
      `SELECT slug,
              COUNT(*) AS total,
              COUNT(DISTINCT visitor_hash) AS uniq,
              SUM(CASE WHEN day = ?2 THEN 1 ELSE 0 END) AS today
       FROM page_views
       WHERE kind = 'teardown' AND slug IS NOT NULL AND day >= ?1
       GROUP BY slug
       ORDER BY total DESC, slug ASC
       LIMIT ?3`,
    )
      .bind(start, today, top)
      .all<Record<string, number | string | null>>();
    return json({
      ok: true,
      days,
      items: (res.results ?? []).map((row) => ({
        slug: String(row.slug ?? ''),
        total: Number(row.total ?? 0),
        uniqueVisitors: Number(row.uniq ?? 0),
        today: Number(row.today ?? 0),
      })),
    });
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}
