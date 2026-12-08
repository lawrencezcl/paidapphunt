import {
  ALLOWED_COUNTRIES,
  COUNTRY_META,
  computeArbitrageSignal,
  estimateMonthlyRevenueRange,
  slugifyAppName,
} from './radar';
import {
  computeForensicVerdict,
  type ForensicVerdictCode,
} from './teardownSynthesizer';
import type {
  AppRecord,
  CountryCode,
  DailyRanking,
  PlatformFilter,
} from '../types/radar';

export interface IntelligenceScatterPoint {
  appId: string;
  name: string;
  developer: string;
  platform: 'ios' | 'android';
  iconUrl: string;
  iconAccent: string;
  primaryGenre: string;
  subNicheLabel: string;
  slug: string;
  priceUsd: number;
  formattedPrice: string;
  soloBuildDifficulty: number;
  estimatedMvpWeeks: number;
  backendDependency: AppRecord['backendDependency'];
  averageRating: number;
  ratingCount: number;
  hijackScore: number;
  verdictCode: ForensicVerdictCode;
  verdictLabel: string;
  monthlyMidUsd: number;
  monthlyRangeLabel: string;
  monthsSinceUpdate: number;
  bestCountry: CountryCode;
  bestRank: number;
  arbitrageSignal: string | null;
}

export interface CategoryIntelligenceRow {
  genre: string;
  appCount: number;
  iosCount: number;
  androidCount: number;
  totalMonthlyMidUsd: number;
  avgPriceUsd: number;
  avgHijackScore: number;
  localOnlyPct: number;
  avgDifficulty: number;
}

export interface MarketHeatmapRow {
  country: CountryCode;
  code: string;
  nameEn: string;
  nameZh: string;
  currency: string;
  appCount: number;
  avgPriceUsd: number;
  totalMonthlyMidUsd: number;
  openGapCount: number;
  topAppName: string;
}

export interface PriceTierBucket {
  id: string;
  label: string;
  minUsd: number;
  maxUsd: number;
  iosCount: number;
  androidCount: number;
  totalCount: number;
  avgHijackScore: number;
}

export interface SubNicheSummaryRow {
  subNicheId: string;
  subNicheLabel: string;
  appCount: number;
  avgPriceUsd: number;
  avgHijackScore: number;
  totalMonthlyMidUsd: number;
  topAppName: string;
  topAppSlug: string;
}

export interface IntelligenceDashboardData {
  generatedAt: string;
  filters: {
    platform: PlatformFilter;
    country: CountryCode | 'all';
    genre: string;
  };
  kpis: {
    totalApps: number;
    iosCount: number;
    androidCount: number;
    totalMonthlyMidUsd: number;
    iosMonthlyMidUsd: number;
    androidMonthlyMidUsd: number;
    primeAndZombieCount: number;
    primeAndZombiePct: number;
    medianPriceUsd: number;
    iosMedianPriceUsd: number;
    androidMedianPriceUsd: number;
    localOnlyPct: number;
    avgMvpWeeks: number;
    easySoloPct: number;
  };
  scatterPoints: IntelligenceScatterPoint[];
  categories: CategoryIntelligenceRow[];
  markets: MarketHeatmapRow[];
  priceTiers: PriceTierBucket[];
  subNiches: SubNicheSummaryRow[];
  zombieTargets: IntelligenceScatterPoint[];
  arbitrageLeaders: IntelligenceScatterPoint[];
  availableGenres: string[];
}

const FX_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.09,
  GBP: 1.27,
  JPY: 1 / 152,
  HKD: 1 / 7.8,
  TWD: 1 / 32,
};

function toUsd(price: number, currency: string): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return price * (FX_TO_USD[currency] ?? 1);
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2))
    : Number(sorted[mid].toFixed(2));
}

export function buildIntelligenceDashboard(
  apps: AppRecord[],
  rankings: DailyRanking[],
  options?: {
    platform?: PlatformFilter;
    country?: CountryCode | 'all';
    genre?: string;
  },
): IntelligenceDashboardData {
  const platform: PlatformFilter = options?.platform ?? 'all';
  const countryFilter: CountryCode | 'all' = options?.country ?? 'all';
  const genreFilter = (options?.genre ?? 'all').trim();

  // Group rankings by appId once (O(N))
  const rankingsByApp = new Map<string, DailyRanking[]>();
  for (const r of rankings) {
    const arr = rankingsByApp.get(r.appId);
    if (arr) arr.push(r);
    else rankingsByApp.set(r.appId, [r]);
  }

  // Filter apps by platform & country
  const baseApps = apps.filter((app) => {
    if (platform !== 'all' && app.platform !== platform) return false;
    if (countryFilter !== 'all') {
      const appRanks = rankingsByApp.get(app.id) ?? [];
      if (!appRanks.some((r) => r.country === countryFilter)) return false;
    }
    return true;
  });

  const genreSet = new Set<string>();
  for (const app of baseApps) {
    genreSet.add(app.primaryGenre);
  }
  const availableGenres = Array.from(genreSet).sort((a, b) => a.localeCompare(b));

  const scopedApps =
    genreFilter && genreFilter !== 'all'
      ? baseApps.filter((a) => a.primaryGenre === genreFilter)
      : baseApps;

  const allPoints: IntelligenceScatterPoint[] = [];
  const categoryMap = new Map<
    string,
    {
      appCount: number;
      iosCount: number;
      androidCount: number;
      totalMonthlyMidUsd: number;
      priceSum: number;
      hijackSum: number;
      localCount: number;
      diffSum: number;
    }
  >();

  const subNicheMap = new Map<
    string,
    {
      label: string;
      appCount: number;
      priceSum: number;
      hijackSum: number;
      totalMonthlyMidUsd: number;
      topAppName: string;
      topAppSlug: string;
      topRev: number;
    }
  >();

  const marketAccum = new Map<
    CountryCode,
    {
      appIds: Set<string>;
      priceSumUsd: number;
      priceCount: number;
      revSum: number;
      topRank: number;
      topAppName: string;
    }
  >();
  for (const c of ALLOWED_COUNTRIES) {
    marketAccum.set(c, {
      appIds: new Set(),
      priceSumUsd: 0,
      priceCount: 0,
      revSum: 0,
      topRank: 9999,
      topAppName: '—',
    });
  }

  const tierDefs = [
    { id: 't1', label: '$0.99–$2.99', minUsd: 0, maxUsd: 2.999 },
    { id: 't2', label: '$3–$5.99', minUsd: 3, maxUsd: 5.999 },
    { id: 't3', label: '$6–$9.99', minUsd: 6, maxUsd: 9.999 },
    { id: 't4', label: '$10–$19.99', minUsd: 10, maxUsd: 19.999 },
    { id: 't5', label: '$20+', minUsd: 20, maxUsd: Number.POSITIVE_INFINITY },
  ];
  const tierAccum = tierDefs.map((t) => ({
    ...t,
    iosCount: 0,
    androidCount: 0,
    hijackSum: 0,
  }));

  let totalMonthlyMidUsd = 0;
  let iosMonthlyMidUsd = 0;
  let androidMonthlyMidUsd = 0;
  let primeAndZombieCount = 0;
  let localOnlyCount = 0;
  let easySoloCount = 0;
  let mvpWeeksSum = 0;
  const allPrices: number[] = [];
  const iosPrices: number[] = [];
  const aosPrices: number[] = [];

  for (const app of scopedApps) {
    const appRankings = rankingsByApp.get(app.id) ?? [];
    const activeRanks =
      countryFilter !== 'all'
        ? appRankings.filter((r) => r.country === countryFilter)
        : appRankings;

    const verdict = computeForensicVerdict(app, activeRanks.length ? activeRanks : appRankings);

    const bestRanking =
      (activeRanks.length ? activeRanks : appRankings).reduce<DailyRanking | null>(
        (best, cur) => (!best || cur.rank < best.rank ? cur : best),
        null,
      ) ?? null;

    const revRange = estimateMonthlyRevenueRange({
      rank: bestRanking?.rank ?? verdict.bestRank,
      price: bestRanking?.price ?? verdict.effectivePriceUsd,
      currency: bestRanking?.currency ?? 'USD',
      monetizationType: app.monetizationType,
      ratingCount: app.ratingCount,
      country: bestRanking?.country ?? verdict.bestCountry,
    });
    const monthlyMidUsd = Math.round((revRange.lowUsd + revRange.highUsd) / 2);

    const crossRanks: Partial<Record<CountryCode, number>> = {};
    for (const r of appRankings) {
      crossRanks[r.country] = r.rank;
    }
    const arbitrageSignal = computeArbitrageSignal(crossRanks);
    const slug = app.teardownSlug || slugifyAppName(app.name, app.storeId, app.platform);

    const point: IntelligenceScatterPoint = {
      appId: app.id,
      name: app.name,
      developer: app.developer,
      platform: app.platform,
      iconUrl: app.iconUrl,
      iconAccent: app.iconAccent,
      primaryGenre: app.primaryGenre,
      subNicheLabel: verdict.subNicheLabel,
      slug,
      priceUsd: verdict.effectivePriceUsd,
      formattedPrice: verdict.formattedPrice,
      soloBuildDifficulty: app.soloBuildDifficulty,
      estimatedMvpWeeks: app.estimatedMvpWeeks,
      backendDependency: app.backendDependency,
      averageRating: app.averageRating,
      ratingCount: app.ratingCount,
      hijackScore: verdict.hijackScore,
      verdictCode: verdict.verdictCode,
      verdictLabel: verdict.verdictLabel,
      monthlyMidUsd,
      monthlyRangeLabel: revRange.label,
      monthsSinceUpdate: verdict.monthsSinceUpdate,
      bestCountry: verdict.bestCountry,
      bestRank: verdict.bestRank,
      arbitrageSignal,
    };
    allPoints.push(point);

    totalMonthlyMidUsd += monthlyMidUsd;
    if (app.platform === 'android') {
      androidMonthlyMidUsd += monthlyMidUsd;
      aosPrices.push(verdict.effectivePriceUsd);
    } else {
      iosMonthlyMidUsd += monthlyMidUsd;
      iosPrices.push(verdict.effectivePriceUsd);
    }
    allPrices.push(verdict.effectivePriceUsd);

    if (
      verdict.verdictCode === 'PRIME_HIJACK' ||
      verdict.verdictCode === 'ZOMBIE_GOLDMINE'
    ) {
      primeAndZombieCount += 1;
    }
    if (app.backendDependency === 'local_only') localOnlyCount += 1;
    if (app.soloBuildDifficulty <= 4) easySoloCount += 1;
    mvpWeeksSum += app.estimatedMvpWeeks;

    // Price tier accumulation
    const bucket = tierAccum.find(
      (b) => verdict.effectivePriceUsd >= b.minUsd && verdict.effectivePriceUsd <= b.maxUsd,
    );
    if (bucket) {
      if (app.platform === 'android') bucket.androidCount += 1;
      else bucket.iosCount += 1;
      bucket.hijackSum += verdict.hijackScore;
    }

    // Sub-niche accumulation
    const sn = subNicheMap.get(verdict.subNicheId) ?? {
      label: verdict.subNicheLabel,
      appCount: 0,
      priceSum: 0,
      hijackSum: 0,
      totalMonthlyMidUsd: 0,
      topAppName: app.name,
      topAppSlug: slug,
      topRev: -1,
    };
    sn.appCount += 1;
    sn.priceSum += verdict.effectivePriceUsd;
    sn.hijackSum += verdict.hijackScore;
    sn.totalMonthlyMidUsd += monthlyMidUsd;
    if (monthlyMidUsd > sn.topRev) {
      sn.topRev = monthlyMidUsd;
      sn.topAppName = app.name;
      sn.topAppSlug = slug;
    }
    subNicheMap.set(verdict.subNicheId, sn);

    // Market heatmap accumulation across all rankings of scoped apps
    const seenCountryForApp = new Set<CountryCode>();
    for (const r of appRankings) {
      if (seenCountryForApp.has(r.country)) continue;
      seenCountryForApp.add(r.country);
      const m = marketAccum.get(r.country);
      if (!m) continue;
      m.appIds.add(app.id);
      const usd = toUsd(r.price, r.currency);
      if (usd > 0) {
        m.priceSumUsd += usd;
        m.priceCount += 1;
      }
      const mRev = estimateMonthlyRevenueRange({
        rank: r.rank,
        price: r.price,
        currency: r.currency,
        monetizationType: app.monetizationType,
        ratingCount: app.ratingCount,
        country: r.country,
      });
      m.revSum += Math.round((mRev.lowUsd + mRev.highUsd) / 2);
      if (r.rank < m.topRank) {
        m.topRank = r.rank;
        m.topAppName = app.name;
      }
    }
  }

  // Category aggregation across baseApps (so clicking a category keeps all categories visible for switching!)
  for (const app of baseApps) {
    const appRankings = rankingsByApp.get(app.id) ?? [];
    const activeRanks =
      countryFilter !== 'all'
        ? appRankings.filter((r) => r.country === countryFilter)
        : appRankings;
    const verdict = computeForensicVerdict(app, activeRanks.length ? activeRanks : appRankings);
    const bestRanking =
      (activeRanks.length ? activeRanks : appRankings).reduce<DailyRanking | null>(
        (best, cur) => (!best || cur.rank < best.rank ? cur : best),
        null,
      ) ?? null;
    const revRange = estimateMonthlyRevenueRange({
      rank: bestRanking?.rank ?? verdict.bestRank,
      price: bestRanking?.price ?? verdict.effectivePriceUsd,
      currency: bestRanking?.currency ?? 'USD',
      monetizationType: app.monetizationType,
      ratingCount: app.ratingCount,
      country: bestRanking?.country ?? verdict.bestCountry,
    });
    const monthlyMidUsd = Math.round((revRange.lowUsd + revRange.highUsd) / 2);

    const cat = categoryMap.get(app.primaryGenre) ?? {
      appCount: 0,
      iosCount: 0,
      androidCount: 0,
      totalMonthlyMidUsd: 0,
      priceSum: 0,
      hijackSum: 0,
      localCount: 0,
      diffSum: 0,
    };
    cat.appCount += 1;
    if (app.platform === 'android') cat.androidCount += 1;
    else cat.iosCount += 1;
    cat.totalMonthlyMidUsd += monthlyMidUsd;
    cat.priceSum += verdict.effectivePriceUsd;
    cat.hijackSum += verdict.hijackScore;
    if (app.backendDependency === 'local_only') cat.localCount += 1;
    cat.diffSum += app.soloBuildDifficulty;
    categoryMap.set(app.primaryGenre, cat);
  }

  const categories: CategoryIntelligenceRow[] = Array.from(categoryMap.entries())
    .map(([genre, c]) => ({
      genre,
      appCount: c.appCount,
      iosCount: c.iosCount,
      androidCount: c.androidCount,
      totalMonthlyMidUsd: c.totalMonthlyMidUsd,
      avgPriceUsd: Number((c.priceSum / Math.max(1, c.appCount)).toFixed(2)),
      avgHijackScore: Math.round(c.hijackSum / Math.max(1, c.appCount)),
      localOnlyPct: Math.round((c.localCount / Math.max(1, c.appCount)) * 100),
      avgDifficulty: Number((c.diffSum / Math.max(1, c.appCount)).toFixed(1)),
    }))
    .sort((a, b) => b.totalMonthlyMidUsd - a.totalMonthlyMidUsd)
    .slice(0, 12);

  const totalScoped = scopedApps.length;
  const markets: MarketHeatmapRow[] = ALLOWED_COUNTRIES.map((country) => {
    const meta = COUNTRY_META[country];
    const m = marketAccum.get(country)!;
    const count = m.appIds.size;
    return {
      country,
      code: meta.code,
      nameEn: meta.nameEn,
      nameZh: meta.nameZh,
      currency: meta.currency,
      appCount: count,
      avgPriceUsd: m.priceCount ? Number((m.priceSumUsd / m.priceCount).toFixed(2)) : 0,
      totalMonthlyMidUsd: m.revSum,
      openGapCount: Math.max(0, totalScoped - count),
      topAppName: m.topAppName,
    };
  });

  const priceTiers: PriceTierBucket[] = tierAccum.map((t) => {
    const totalCount = t.iosCount + t.androidCount;
    return {
      id: t.id,
      label: t.label,
      minUsd: t.minUsd,
      maxUsd: t.maxUsd,
      iosCount: t.iosCount,
      androidCount: t.androidCount,
      totalCount,
      avgHijackScore: totalCount ? Math.round(t.hijackSum / totalCount) : 0,
    };
  });

  const subNiches: SubNicheSummaryRow[] = Array.from(subNicheMap.entries())
    .map(([subNicheId, s]) => ({
      subNicheId,
      subNicheLabel: s.label,
      appCount: s.appCount,
      avgPriceUsd: Number((s.priceSum / Math.max(1, s.appCount)).toFixed(2)),
      avgHijackScore: Math.round(s.hijackSum / Math.max(1, s.appCount)),
      totalMonthlyMidUsd: s.totalMonthlyMidUsd,
      topAppName: s.topAppName,
      topAppSlug: s.topAppSlug,
    }))
    .sort((a, b) => b.avgHijackScore - a.avgHijackScore || b.totalMonthlyMidUsd - a.totalMonthlyMidUsd);

  // Stratified representative 160 scatter points across all 4 verdicts & difficulty bands
  const byVerdict = new Map<ForensicVerdictCode, IntelligenceScatterPoint[]>([
    ['PRIME_HIJACK', []],
    ['ZOMBIE_GOLDMINE', []],
    ['NICHE_WEDGE', []],
    ['CRAFT_FORTRESS', []],
  ]);
  for (const pt of [...allPoints].sort(
    (a, b) => b.monthlyMidUsd - a.monthlyMidUsd || b.ratingCount - a.ratingCount,
  )) {
    byVerdict.get(pt.verdictCode)?.push(pt);
  }
  const quotas: Array<[ForensicVerdictCode, number]> = [
    ['PRIME_HIJACK', 50],
    ['ZOMBIE_GOLDMINE', 40],
    ['NICHE_WEDGE', 45],
    ['CRAFT_FORTRESS', 25],
  ];
  const pickedIds = new Set<string>();
  const scatterPoints: IntelligenceScatterPoint[] = [];
  for (const [code, quota] of quotas) {
    const bucket = byVerdict.get(code) ?? [];
    // Evenly stride through bucket so both top-grossing leaders and mid-tier apps appear
    const step = bucket.length > quota ? bucket.length / quota : 1;
    for (let i = 0; i < Math.min(quota, bucket.length); i++) {
      const candidate = bucket[Math.min(bucket.length - 1, Math.floor(i * step))];
      if (candidate && !pickedIds.has(candidate.appId)) {
        pickedIds.add(candidate.appId);
        scatterPoints.push(candidate);
      }
    }
  }
  if (scatterPoints.length < Math.min(160, allPoints.length)) {
    for (const pt of allPoints) {
      if (scatterPoints.length >= 160) break;
      if (!pickedIds.has(pt.appId)) {
        pickedIds.add(pt.appId);
        scatterPoints.push(pt);
      }
    }
  }
  scatterPoints.sort((a, b) => b.monthlyMidUsd - a.monthlyMidUsd || b.hijackScore - a.hijackScore);

  // Zombie Cash Cows & Bleeding Low-Rating Incumbents
  const zombieTargets = [...allPoints]
    .filter(
      (p) =>
        p.verdictCode === 'ZOMBIE_GOLDMINE' ||
        p.monthsSinceUpdate >= 10 ||
        (p.averageRating <= 4.3 && p.ratingCount >= 200),
    )
    .sort((a, b) => b.hijackScore - a.hijackScore || b.monthsSinceUpdate - a.monthsSinceUpdate)
    .slice(0, 12);

  // Top Cross-Region Arbitrage Leaders
  const arbitrageLeaders = [...allPoints]
    .filter((p) => Boolean(p.arbitrageSignal))
    .sort((a, b) => b.monthlyMidUsd - a.monthlyMidUsd || b.hijackScore - a.hijackScore)
    .slice(0, 12);

  const iosCount = scopedApps.filter((a) => a.platform === 'ios').length;
  const androidCount = scopedApps.length - iosCount;

  return {
    generatedAt: new Date().toISOString(),
    filters: {
      platform,
      country: countryFilter,
      genre: genreFilter || 'all',
    },
    kpis: {
      totalApps: totalScoped,
      iosCount,
      androidCount,
      totalMonthlyMidUsd,
      iosMonthlyMidUsd,
      androidMonthlyMidUsd,
      primeAndZombieCount,
      primeAndZombiePct: totalScoped
        ? Math.round((primeAndZombieCount / totalScoped) * 100)
        : 0,
      medianPriceUsd: median(allPrices),
      iosMedianPriceUsd: median(iosPrices),
      androidMedianPriceUsd: median(aosPrices),
      localOnlyPct: totalScoped ? Math.round((localOnlyCount / totalScoped) * 100) : 0,
      avgMvpWeeks: totalScoped ? Number((mvpWeeksSum / totalScoped).toFixed(1)) : 0,
      easySoloPct: totalScoped ? Math.round((easySoloCount / totalScoped) * 100) : 0,
    },
    scatterPoints,
    categories,
    markets,
    priceTiers,
    subNiches,
    zombieTargets,
    arbitrageLeaders,
    availableGenres,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportIntelligenceCsv(points: IntelligenceScatterPoint[]): string {
  const headers = [
    'App Name',
    'Platform',
    'Developer',
    'Genre',
    'Sub-Niche',
    'Price (USD)',
    'Est Monthly Revenue (USD)',
    'Hijack Score',
    'Verdict',
    'Solo Difficulty',
    'Est MVP Weeks',
    'Backend',
    'Rating',
    'Rating Count',
    'Months Since Update',
    'Arbitrage Signal',
  ];
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...points.map((p) =>
      [
        p.name,
        p.platform.toUpperCase(),
        p.developer,
        p.primaryGenre,
        p.subNicheLabel,
        p.priceUsd.toFixed(2),
        p.monthlyMidUsd,
        p.hijackScore,
        p.verdictLabel,
        p.soloBuildDifficulty,
        p.estimatedMvpWeeks,
        p.backendDependency,
        p.averageRating.toFixed(1),
        p.ratingCount,
        p.monthsSinceUpdate,
        p.arbitrageSignal ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  return lines.join('\n');
}
