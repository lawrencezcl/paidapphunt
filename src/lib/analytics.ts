import type {
  AppAppearance,
  ChartChannel,
  ChartRow,
  DirectoryEntry,
  GenreKey,
  GlobalSnapshot,
  HeatLens,
  MarketRecord,
  RegionCode,
} from '../types';

export function buildChartKey(channel: ChartChannel, genre: GenreKey): string {
  if (channel === 'free') return 'free:all';
  if (channel === 'grossing' && genre === '6007') return 'grossing:6007';
  if (channel === 'grossing') return 'grossing:all';
  return `paid:${genre}`;
}

/**
 * Resolves the best available chart for a market, gracefully reporting if a fallback chart was used.
 */
export function resolveMarketChart(
  market: MarketRecord,
  channel: ChartChannel,
  genre: GenreKey,
): { key: string; rows: ChartRow[]; isFallback: boolean } {
  const desired = buildChartKey(channel, genre);
  const direct = market.charts[desired];
  if (Array.isArray(direct) && direct.length > 0) {
    return { key: desired, rows: direct, isFallback: false };
  }
  const fallbackOrder =
    channel === 'grossing'
      ? ['grossing:all', 'paid:all']
      : channel === 'free'
        ? ['free:all', 'paid:all']
        : [`paid:${genre}`, 'paid:all'];

  for (const fb of fallbackOrder) {
    const candidate = market.charts[fb];
    if (Array.isArray(candidate) && candidate.length > 0) {
      return { key: fb, rows: candidate, isFallback: fb !== desired };
    }
  }
  return { key: desired, rows: [], isFallback: false };
}

export interface MarketMetrics {
  market: MarketRecord;
  chartKey: string;
  rows: ChartRow[];
  isFallback: boolean;
  avgUsd: number;
  maxUsd: number;
  avgRating: number | null;
  lowRatingCount: number;
  globalHitCount: number;
  /** Normalized 0..1 score for active HeatLens */
  heatNorm: number;
  displayValue: string;
}

export function buildReachMap(snapshot: GlobalSnapshot, chartKey: string): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const [cc, m] of Object.entries(snapshot.markets)) {
    const rows = m.charts[chartKey] ?? [];
    for (const r of rows) {
      let s = sets.get(r.id);
      if (!s) {
        s = new Set();
        sets.set(r.id, s);
      }
      s.add(cc);
    }
  }
  const out = new Map<string, number>();
  for (const [id, s] of sets.entries()) out.set(id, s.size);
  return out;
}

export function computeMarketMetrics(
  snapshot: GlobalSnapshot,
  channel: ChartChannel,
  genre: GenreKey,
  lens: HeatLens,
): Map<string, MarketMetrics> {
  const targetKey = buildChartKey(channel, genre);
  const reachMap = buildReachMap(snapshot, targetKey);
  const rawList: Array<{
    cc: string;
    market: MarketRecord;
    chartKey: string;
    rows: ChartRow[];
    isFallback: boolean;
    avgUsd: number;
    maxUsd: number;
    avgRating: number | null;
    lowRatingCount: number;
    globalHitCount: number;
    rawScore: number;
  }> = [];

  for (const [cc, market] of Object.entries(snapshot.markets)) {
    const resolved = resolveMarketChart(market, channel, genre);
    const rows = resolved.rows;
    const paidPrices = rows.map((r) => r.usd).filter((v) => v > 0);
    const avgUsd = paidPrices.length
      ? paidPrices.reduce((a, b) => a + b, 0) / paidPrices.length
      : 0;
    const maxUsd = paidPrices.length ? Math.max(...paidPrices) : 0;

    const ratings = rows
      .map((r) => snapshot.apps[r.id]?.rating)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgRating = ratings.length
      ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2))
      : null;
    const lowRatingCount = ratings.filter((v) => v < 4.2).length;
    const globalHitCount = rows.filter((r) => (reachMap.get(r.id) ?? 0) >= 5).length;

    let rawScore = avgUsd;
    if (lens === 'reach' || lens === 'arcs') {
      rawScore = rows.length
        ? rows.reduce((sum, r) => sum + (reachMap.get(r.id) ?? 1), 0) / rows.length
        : 0;
    } else if (lens === 'rating') {
      // Higher heat = more low-rated apps (< 4.2★) / lower average rating -> bigger improvement opportunity
      rawScore = avgRating !== null ? Math.max(0, 5 - avgRating) : 0;
    }

    rawList.push({
      cc,
      market,
      chartKey: resolved.key,
      rows,
      isFallback: resolved.isFallback,
      avgUsd,
      maxUsd,
      avgRating,
      lowRatingCount,
      globalHitCount,
      rawScore,
    });
  }

  const values = rawList.filter((x) => !x.isFallback && x.rows.length > 0).map((x) => x.rawScore);
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 1;
  const span = Math.max(0.01, maxVal - minVal);

  const result = new Map<string, MarketMetrics>();
  for (const item of rawList) {
    const heatNorm = item.rows.length
      ? Math.max(0.06, Math.min(1, (item.rawScore - minVal) / span))
      : 0;

    let displayValue = '—';
    if (item.rows.length > 0) {
      if (lens === 'price') {
        displayValue =
          item.avgUsd > 0
            ? `$${item.avgUsd.toFixed(2)}`
            : item.chartKey.startsWith('grossing:')
              ? 'IAP'
              : item.chartKey.startsWith('free:')
                ? 'Free'
                : '—';
      } else if (lens === 'reach' || lens === 'arcs') {
        displayValue = `${item.rawScore.toFixed(1)} mkts`;
      } else {
        displayValue = item.avgRating !== null ? `${item.avgRating.toFixed(2)}★` : '—';
      }
    }

    result.set(item.cc, {
      market: item.market,
      chartKey: item.chartKey,
      rows: item.rows,
      isFallback: item.isFallback,
      avgUsd: item.avgUsd,
      maxUsd: item.maxUsd,
      avgRating: item.avgRating,
      lowRatingCount: item.lowRatingCount,
      globalHitCount: item.globalHitCount,
      heatNorm,
      displayValue,
    });
  }
  return result;
}

export function getAppAppearances(snapshot: GlobalSnapshot, appId: string): AppAppearance[] {
  const out: AppAppearance[] = [];
  for (const [countryKey, market] of Object.entries(snapshot.markets)) {
    for (const [chartKey, rows] of Object.entries(market.charts)) {
      const hit = rows.find((r) => r.id === appId);
      if (hit) {
        out.push({
          countryKey,
          countryCode: market.code,
          countryZh: market.zh,
          countryEn: market.en,
          chartKey,
          rank: hit.r,
          priceLabel: hit.p,
          priceUsd: hit.usd,
          delta: hit.d,
        });
      }
    }
  }
  return out.sort((a, b) => a.rank - b.rank || a.countryCode.localeCompare(b.countryCode));
}

export function buildDirectoryEntries(
  snapshot: GlobalSnapshot,
  channel: ChartChannel,
  genre: GenreKey,
  countryFilter: string,
): DirectoryEntry[] {
  const chartKey = buildChartKey(channel, genre);
  const grouped = new Map<string, AppAppearance[]>();

  for (const [cc, market] of Object.entries(snapshot.markets)) {
    if (countryFilter !== 'all' && cc !== countryFilter) continue;
    const rows = market.charts[chartKey] ?? [];
    for (const row of rows) {
      const list = grouped.get(row.id) ?? [];
      list.push({
        countryKey: cc,
        countryCode: market.code,
        countryZh: market.zh,
        countryEn: market.en,
        chartKey,
        rank: row.r,
        priceLabel: row.p,
        priceUsd: row.usd,
        delta: row.d,
      });
      grouped.set(row.id, list);
    }
  }

  const entries: DirectoryEntry[] = [];
  for (const [id, appearances] of grouped.entries()) {
    const app = snapshot.apps[id];
    if (!app) continue;
    const prices = appearances.map((a) => a.priceUsd).filter((v) => v > 0);
    const uniqueCountries = [...new Set(appearances.map((a) => a.countryKey))];
    entries.push({
      app,
      chartKey,
      bestRank: Math.min(...appearances.map((a) => a.rank)),
      countryCount: uniqueCountries.length,
      avgPriceUsd: prices.length
        ? Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2))
        : 0,
      minPriceUsd: prices.length ? Math.min(...prices) : 0,
      maxPriceUsd: prices.length ? Math.max(...prices) : 0,
      countries: uniqueCountries,
      appearances: appearances.sort((a, b) => a.rank - b.rank),
    });
  }

  return entries;
}

export function filterAndSortDirectory(
  entries: DirectoryEntry[],
  opts: {
    query: string;
    priceTier: 'all' | 'free' | 'low' | 'mid' | 'high';
    sortBy: 'reach' | 'rank' | 'price_desc' | 'rating_asc' | 'reviews' | 'updated';
  },
): DirectoryEntry[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = entries.filter((e) => {
    if (opts.priceTier === 'free' && e.avgPriceUsd > 0) return false;
    if (opts.priceTier === 'low' && !(e.avgPriceUsd > 0 && e.avgPriceUsd < 5)) return false;
    if (opts.priceTier === 'mid' && !(e.avgPriceUsd >= 5 && e.avgPriceUsd < 10)) return false;
    if (opts.priceTier === 'high' && !(e.avgPriceUsd >= 10)) return false;
    if (q) {
      const hay = `${e.app.name} ${e.app.developer} ${e.app.genreName} ${e.app.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (opts.sortBy === 'rank') return a.bestRank - b.bestRank || b.countryCount - a.countryCount;
    if (opts.sortBy === 'price_desc') return b.avgPriceUsd - a.avgPriceUsd || b.countryCount - a.countryCount;
    if (opts.sortBy === 'rating_asc') {
      const ra = a.app.rating ?? 99;
      const rb = b.app.rating ?? 99;
      return ra - rb || b.countryCount - a.countryCount;
    }
    if (opts.sortBy === 'reviews') return b.app.ratingCount - a.app.ratingCount;
    if (opts.sortBy === 'updated') return (b.app.updatedDate || '').localeCompare(a.app.updatedDate || '');
    return b.countryCount - a.countryCount || a.bestRank - b.bestRank;
  });
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function regionMatches(market: MarketRecord, region: RegionCode): boolean {
  return region === 'all' || market.region === region;
}

export function heatColorCss(norm: number, dark: boolean): string {
  const clamped = Math.max(0, Math.min(1, norm));
  if (clamped >= 0.72) return dark ? '#f97316' : '#ea580c';
  if (clamped >= 0.42) return dark ? '#fbbf24' : '#d97706';
  return dark ? '#38bdf8' : '#0284c7';
}

/**
 * Returns the next scheduled 02:00 UTC daily sync timestamp in epoch milliseconds.
 */
export function computeNextDailySyncUtc(nowMs = Date.now(), utcHour = 2): number {
  const d = new Date(nowMs);
  const candidate = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), utcHour, 0, 0, 0);
  if (candidate > nowMs) return candidate;
  return candidate + 24 * 60 * 60 * 1000;
}

export function formatCountdownMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}
