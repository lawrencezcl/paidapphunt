import { getAppAppearances } from './analytics';
import { formatAppHeadlinePrice } from './currency';
import type { AppAppearance, AppMeta, GlobalSnapshot } from '../types';

export interface OpportunityItem {
  app: AppMeta;
  bestRank: number;
  countryCount: number;
  priceLabel: string;
  usPriceUsd: number;
  bestCountryKey: string;
  hasNewEntry: boolean;
}

export interface OpportunityRadarData {
  newEntries: OpportunityItem[];
  lowRatingHighReach: OpportunityItem[];
  lowReviewTop10: OpportunityItem[];
  lowReviewThreshold: number;
  lowReviewUsedFallback: boolean;
}

export interface CategoryMedianResult {
  genreId: string;
  genreName: string;
  medianUsd: number;
  sampleCount: number;
  appUsd: number;
  diffPct: number;
}

export interface SavedSnapshotMeta {
  price: string;
  priceUsd: number;
  version: string;
  bestRank: number | null;
  countryCount: number;
  savedAt: string;
}

export interface SavedDiffBadges {
  rankDelta: number | null; // positive = improved (rank number decreased)
  versionChanged: { from: string; to: string } | null;
  priceChanged: { from: string; to: string } | null;
  reachDelta: number | null;
}

function buildPaidStats(snapshot: GlobalSnapshot): OpportunityItem[] {
  const stats = new Map<
    string,
    {
      countries: Set<string>;
      bestRank: number;
      bestCountryKey: string;
      hasNewEntry: boolean;
      usPriceUsd: number;
    }
  >();

  for (const [cc, market] of Object.entries(snapshot.markets)) {
    for (const [chartKey, rows] of Object.entries(market.charts)) {
      if (!chartKey.startsWith('paid:')) continue;
      for (const row of rows) {
        if (!snapshot.apps[row.id]) continue;
        let rec = stats.get(row.id);
        if (!rec) {
          rec = {
            countries: new Set(),
            bestRank: row.r,
            bestCountryKey: cc,
            hasNewEntry: row.d === 'new',
            usPriceUsd: cc === 'us' ? row.usd : 0,
          };
          stats.set(row.id, rec);
        }
        rec.countries.add(cc);
        if (row.r < rec.bestRank) {
          rec.bestRank = row.r;
          rec.bestCountryKey = cc;
        }
        if (row.d === 'new') rec.hasNewEntry = true;
        if (cc === 'us' && row.usd > 0) rec.usPriceUsd = row.usd;
      }
    }
  }

  const out: OpportunityItem[] = [];
  for (const [id, rec] of stats.entries()) {
    const app = snapshot.apps[id];
    if (!app) continue;
    const priceUsd = rec.usPriceUsd > 0 ? rec.usPriceUsd : app.usPrice;
    // Exclude free / $0 listings from paid opportunity radar
    if (!Number.isFinite(priceUsd) || priceUsd <= 0) continue;
    out.push({
      app,
      bestRank: rec.bestRank,
      countryCount: rec.countries.size,
      priceLabel: formatAppHeadlinePrice(app),
      usPriceUsd: priceUsd,
      bestCountryKey: rec.bestCountryKey,
      hasNewEntry: rec.hasNewEntry,
    });
  }
  return out;
}

export function computeOpportunityRadar(
  snapshot: GlobalSnapshot,
  limit = 8,
  trueNewIds?: ReadonlySet<string> | null,
): OpportunityRadarData {
  const items = buildPaidStats(snapshot);

  const newEntries = items
    .filter((it) => {
      if (trueNewIds && trueNewIds.size > 0) {
        return trueNewIds.has(it.app.id);
      }
      if (trueNewIds && trueNewIds.size === 0) {
        return false;
      }
      return it.hasNewEntry && it.countryCount <= 2;
    })
    .sort((a, b) => a.bestRank - b.bestRank || b.countryCount - a.countryCount || b.app.ratingCount - a.app.ratingCount)
    .slice(0, limit);

  const lowRatingHighReach = items
    .filter((it) => it.app.rating !== null && it.app.rating > 0 && it.app.rating < 4.2 && it.countryCount >= 3)
    .sort((a, b) => b.countryCount - a.countryCount || (a.app.rating ?? 5) - (b.app.rating ?? 5) || a.bestRank - b.bestRank)
    .slice(0, limit);

  const strictLowRev = items
    .filter((it) => it.bestRank <= 10 && it.app.ratingCount > 0 && it.app.ratingCount < 200)
    .sort((a, b) => b.countryCount - a.countryCount || a.bestRank - b.bestRank || a.app.ratingCount - b.app.ratingCount);

  if (strictLowRev.length >= 6) {
    return {
      newEntries,
      lowRatingHighReach,
      lowReviewTop10: strictLowRev.slice(0, limit),
      lowReviewThreshold: 200,
      lowReviewUsedFallback: false,
    };
  }

  const fallbackTop10 = items
    .filter((it) => it.bestRank <= 10 && it.app.ratingCount > 0)
    .sort((a, b) => a.app.ratingCount - b.app.ratingCount || a.bestRank - b.bestRank)
    .slice(0, limit);

  return {
    newEntries,
    lowRatingHighReach,
    lowReviewTop10: fallbackTop10,
    lowReviewThreshold: 200,
    lowReviewUsedFallback: true,
  };
}

export function medianNumber(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  if (clean.length % 2 === 1) return clean[mid];
  return Number(((clean[mid - 1] + clean[mid]) / 2).toFixed(2));
}

/**
 * Computes US USD Top 20 paid-app median price per canonical `genreId`,
 * strictly excluding free ($0), missing, and non-USD currencies.
 */
export function computeUsCategoryTop20Medians(snapshot: GlobalSnapshot): Map<string, { medianUsd: number; sampleCount: number }> {
  const out = new Map<string, { medianUsd: number; sampleCount: number }>();
  const usMarket = snapshot.markets.us;
  if (!usMarket?.charts) return out;

  for (const [chartKey, rows] of Object.entries(usMarket.charts)) {
    if (!chartKey.startsWith('paid:')) continue;
    const genreId = chartKey.slice('paid:'.length);
    if (!genreId || genreId === 'all') continue;
    const usdPrices = rows
      .filter((r) => r.r <= 20 && String(r.cur || '').toUpperCase() === 'USD' && Number.isFinite(r.usd) && r.usd > 0)
      .map((r) => Number(r.usd));
    const med = medianNumber(usdPrices);
    if (med !== null && usdPrices.length >= 3) {
      out.set(genreId, { medianUsd: med, sampleCount: usdPrices.length });
    }
  }
  return out;
}

export function getCategoryPriceComparison(
  snapshot: GlobalSnapshot,
  app: AppMeta,
): CategoryMedianResult | null {
  const usPrice = Number(app.usPrice);
  const storeIsUs = !app.storeUrl || /apps\.apple\.com\/us\/app\//i.test(app.storeUrl);
  if (!storeIsUs || !Number.isFinite(usPrice) || usPrice <= 0 || !app.genreId) return null;

  const medians = computeUsCategoryTop20Medians(snapshot);
  const entry = medians.get(app.genreId);
  if (!entry || entry.medianUsd <= 0) return null;

  const diffPct = Math.round(((usPrice - entry.medianUsd) / entry.medianUsd) * 100);
  return {
    genreId: app.genreId,
    genreName: app.genreName || app.genreId,
    medianUsd: entry.medianUsd,
    sampleCount: entry.sampleCount,
    appUsd: usPrice,
    diffPct,
  };
}

export function createSavedSnapshotMeta(
  snapshot: GlobalSnapshot,
  appId: string,
  nowIso = new Date().toISOString(),
): SavedSnapshotMeta | null {
  const app = snapshot.apps[appId];
  if (!app) return null;
  const appearances = getAppAppearances(snapshot, appId);
  const paidApps = appearances.filter((a) => a.chartKey.startsWith('paid:'));
  const target = paidApps.length > 0 ? paidApps : appearances;
  const bestRank = target.length > 0 ? Math.min(...target.map((a) => a.rank)) : null;
  const countryCount = new Set(target.map((a) => a.countryKey)).size;
  return {
    price: formatAppHeadlinePrice(app),
    priceUsd: Number(app.usPrice) || 0,
    version: app.version || '',
    bestRank,
    countryCount,
    savedAt: nowIso.slice(0, 10),
  };
}

export function diffSavedSnapshot(
  savedMeta: SavedSnapshotMeta | undefined,
  liveApp: AppMeta,
  liveAppearances: AppAppearance[],
): SavedDiffBadges | null {
  if (!savedMeta) return null;
  const paidApps = liveAppearances.filter((a) => a.chartKey.startsWith('paid:'));
  const target = paidApps.length > 0 ? paidApps : liveAppearances;
  const liveBestRank = target.length > 0 ? Math.min(...target.map((a) => a.rank)) : null;
  const liveCountryCount = new Set(target.map((a) => a.countryKey)).size;
  const livePrice = formatAppHeadlinePrice(liveApp);
  const liveVersion = liveApp.version || '';

  const rankDelta =
    savedMeta.bestRank !== null && liveBestRank !== null && savedMeta.bestRank !== liveBestRank
      ? savedMeta.bestRank - liveBestRank // positive means improved (e.g. #10 -> #4 = +6)
      : null;

  const versionChanged =
    savedMeta.version && liveVersion && savedMeta.version !== liveVersion
      ? { from: savedMeta.version, to: liveVersion }
      : null;

  const priceChanged =
    savedMeta.price && livePrice && livePrice !== '—' && savedMeta.price !== livePrice
      ? { from: savedMeta.price, to: livePrice }
      : null;

  const reachDelta =
    liveCountryCount !== savedMeta.countryCount ? liveCountryCount - savedMeta.countryCount : null;

  if (rankDelta === null && !versionChanged && !priceChanged && reachDelta === null) return null;
  return { rankDelta, versionChanged, priceChanged, reachDelta };
}
