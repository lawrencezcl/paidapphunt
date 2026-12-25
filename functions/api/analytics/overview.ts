import {
  clampDays,
  ensureAnalyticsTables,
  json,
  utcDay,
  utcDayOffset,
  type AnalyticsEnv,
} from '../../_lib/analytics';

/**
 * GET /api/analytics/overview?days=30
 *
 * Public, aggregated read-only analytics for the /analytics/ dashboard:
 *  - teardown article views (total / unique / period / today) & daily trend
 *  - search keyword analytics (top queries, zero-result queries, clicks, CTR)
 * No raw visitor identifiers, IPs or user agents are ever returned.
 *
 * If env.ANALYTICS_TOKEN is configured, requests must pass `?token=` or
 * `x-analytics-token`; otherwise the endpoint is public.
 */
export async function onRequestGet(context: { request: Request; env: AnalyticsEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);

  const url = new URL(request.url);
  if (env.ANALYTICS_TOKEN && env.ANALYTICS_TOKEN.length >= 8) {
    const supplied = url.searchParams.get('token') || request.headers.get('x-analytics-token') || '';
    if (supplied !== env.ANALYTICS_TOKEN) {
      return json({ ok: false, error: 'UNAUTHORIZED' }, 401);
    }
  }

  const days = clampDays(url.searchParams.get('days'), 30);
  const today = utcDay();
  const start = utcDayOffset(days - 1);
  const oneDayAgoIso = new Date(Date.now() - 86400000).toISOString();

  try {
    await ensureAnalyticsTables(env.DB);

    const [
      totalsRow,
      periodRow,
      last24hRow,
      trackedRow,
      articleRows,
      dailyRows,
      searchTotalRow,
      searchPeriodRow,
      clicksPeriodRow,
      topQueryRows,
      clicksByQueryRows,
      zeroQueryRows,
      topClickRows,
      searchDailyRows,
    ] = await Promise.all([
      env.DB.prepare(
        'SELECT COUNT(*) AS total, COUNT(DISTINCT visitor_hash) AS uniq FROM page_views',
      ).first<Record<string, number | null>>(),
      env.DB.prepare(
        'SELECT COUNT(*) AS total, COUNT(DISTINCT visitor_hash) AS uniq FROM page_views WHERE day >= ?1',
      )
        .bind(start)
        .first<Record<string, number | null>>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM page_views WHERE created_at >= ?1')
        .bind(oneDayAgoIso)
        .first<Record<string, number | null>>(),
      env.DB.prepare(
        "SELECT COUNT(DISTINCT slug) AS c FROM page_views WHERE kind = 'teardown' AND slug IS NOT NULL",
      ).first<Record<string, number | null>>(),
      env.DB.prepare(
        `SELECT slug,
                COUNT(*) AS total,
                COUNT(DISTINCT visitor_hash) AS uniq,
                SUM(CASE WHEN day >= ?1 THEN 1 ELSE 0 END) AS period,
                SUM(CASE WHEN day = ?2 THEN 1 ELSE 0 END) AS today
         FROM page_views
         WHERE kind = 'teardown' AND slug IS NOT NULL
         GROUP BY slug
         ORDER BY total DESC, slug ASC
         LIMIT 200`,
      )
        .bind(start, today)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        `SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS uniq
         FROM page_views WHERE day >= ?1 GROUP BY day ORDER BY day`,
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        `SELECT COUNT(*) AS total,
                COUNT(DISTINCT query_norm) AS uniq,
                SUM(CASE WHEN result_count = 0 THEN 1 ELSE 0 END) AS zero
         FROM search_events`,
      ).first<Record<string, number | null>>(),
      env.DB.prepare(
        `SELECT COUNT(*) AS total,
                COUNT(DISTINCT query_norm) AS uniq,
                SUM(CASE WHEN result_count = 0 THEN 1 ELSE 0 END) AS zero
         FROM search_events WHERE day >= ?1`,
      )
        .bind(start)
        .first<Record<string, number | null>>(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM search_clicks WHERE day >= ?1')
        .bind(start)
        .first<Record<string, number | null>>(),
      env.DB.prepare(
        `SELECT query_norm AS q,
                MAX(query) AS sample,
                COUNT(*) AS cnt,
                SUM(CASE WHEN result_count = 0 THEN 1 ELSE 0 END) AS zero
         FROM search_events WHERE day >= ?1
         GROUP BY query_norm ORDER BY cnt DESC, q ASC LIMIT 20`,
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        'SELECT query_norm AS q, COUNT(*) AS c FROM search_clicks WHERE day >= ?1 GROUP BY query_norm',
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        `SELECT query_norm AS q, MAX(query) AS sample, COUNT(*) AS cnt
         FROM search_events
         WHERE day >= ?1 AND result_count = 0
         GROUP BY query_norm ORDER BY cnt DESC, q ASC LIMIT 15`,
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        `SELECT target_kind AS kind, target_id AS id, COUNT(*) AS cnt
         FROM search_clicks WHERE day >= ?1
         GROUP BY target_kind, target_id ORDER BY cnt DESC, id ASC LIMIT 15`,
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
      env.DB.prepare(
        'SELECT day, COUNT(*) AS c FROM search_events WHERE day >= ?1 GROUP BY day ORDER BY day',
      )
        .bind(start)
        .all<Record<string, number | string | null>>(),
    ]);

    const clicksByQuery = new Map<string, number>();
    for (const row of clicksByQueryRows.results ?? []) {
      clicksByQuery.set(String(row.q ?? ''), Number(row.c ?? 0));
    }

    // Zero-fill the period so charts render a continuous series
    const dailyMap = new Map<string, { views: number; unique: number }>();
    for (const row of dailyRows.results ?? []) {
      dailyMap.set(String(row.day ?? ''), {
        views: Number(row.views ?? 0),
        unique: Number(row.uniq ?? 0),
      });
    }
    const searchDailyMap = new Map<string, number>();
    for (const row of searchDailyRows.results ?? []) {
      searchDailyMap.set(String(row.day ?? ''), Number(row.c ?? 0));
    }
    const daily: Array<{ day: string; views: number; unique: number; searches: number }> = [];
    for (let i = 0; i < days; i++) {
      const day = utcDayOffset(days - 1 - i);
      const v = dailyMap.get(day);
      daily.push({
        day,
        views: v?.views ?? 0,
        unique: v?.unique ?? 0,
        searches: searchDailyMap.get(day) ?? 0,
      });
    }

    const periodSearchTotal = Number(searchPeriodRow?.total ?? 0);
    const periodClicks = Number(clicksPeriodRow?.c ?? 0);
    const ctr = periodSearchTotal > 0 ? Math.round((periodClicks / periodSearchTotal) * 1000) / 10 : 0;

    return json({
      ok: true,
      generatedAt: new Date().toISOString(),
      days,
      range: { start, end: today },
      views: {
        total: Number(totalsRow?.total ?? 0),
        uniqueVisitors: Number(totalsRow?.uniq ?? 0),
        last24h: Number(last24hRow?.c ?? 0),
        period: Number(periodRow?.total ?? 0),
        periodUnique: Number(periodRow?.uniq ?? 0),
        trackedArticles: Number(trackedRow?.c ?? 0),
      },
      articles: (articleRows.results ?? []).map((row) => ({
        slug: String(row.slug ?? ''),
        total: Number(row.total ?? 0),
        uniqueVisitors: Number(row.uniq ?? 0),
        period: Number(row.period ?? 0),
        today: Number(row.today ?? 0),
      })),
      daily,
      search: {
        total: Number(searchTotalRow?.total ?? 0),
        uniqueQueries: Number(searchTotalRow?.uniq ?? 0),
        zeroResultTotal: Number(searchTotalRow?.zero ?? 0),
        period: periodSearchTotal,
        periodUniqueQueries: Number(searchPeriodRow?.uniq ?? 0),
        periodZeroResult: Number(searchPeriodRow?.zero ?? 0),
        clicks: periodClicks,
        ctr,
        topQueries: (topQueryRows.results ?? []).map((row) => {
          const q = String(row.q ?? '');
          const cnt = Number(row.cnt ?? 0);
          const clicks = clicksByQuery.get(q) ?? 0;
          return {
            query: String(row.sample ?? q),
            normalized: q,
            count: cnt,
            zeroCount: Number(row.zero ?? 0),
            clicks,
            ctr: cnt > 0 ? Math.round((clicks / cnt) * 1000) / 10 : 0,
          };
        }),
        zeroQueries: (zeroQueryRows.results ?? []).map((row) => ({
          query: String(row.sample ?? row.q ?? ''),
          normalized: String(row.q ?? ''),
          count: Number(row.cnt ?? 0),
        })),
        topClicks: (topClickRows.results ?? []).map((row) => ({
          kind: String(row.kind ?? ''),
          id: String(row.id ?? ''),
          count: Number(row.cnt ?? 0),
        })),
      },
    });
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}
