import type {
  ChartRow,
  ChartType,
  CountryCode,
  IndieBreakEvenResult,
  MonetizationType,
  RadarFilters,
  RevenueEstimate,
} from '../types/radar';

export const ALLOWED_COUNTRIES: readonly CountryCode[] = [
  'us',
  'jp',
  'gb',
  'de',
  'hk',
  'tw',
] as const;

export const ALLOWED_CHART_TYPES: readonly ChartType[] = [
  'top_paid',
  'top_grossing_tools',
] as const;

export const COUNTRY_META: Record<
  CountryCode,
  { code: string; shortEn: string; nameEn: string; nameZh: string; currency: string }
> = {
  us: { code: 'US', shortEn: 'USA', nameEn: 'United States', nameZh: '美国', currency: 'USD' },
  jp: { code: 'JP', shortEn: 'Japan', nameEn: 'Japan', nameZh: '日本', currency: 'JPY' },
  gb: { code: 'GB', shortEn: 'UK', nameEn: 'United Kingdom', nameZh: '英国', currency: 'GBP' },
  de: { code: 'DE', shortEn: 'Germany', nameEn: 'Germany', nameZh: '德国', currency: 'EUR' },
  hk: { code: 'HK', shortEn: 'HK', nameEn: 'Hong Kong', nameZh: '中国香港', currency: 'HKD' },
  tw: { code: 'TW', shortEn: 'Taiwan', nameEn: 'Taiwan', nameZh: '中国台湾', currency: 'TWD' },
};

export const AUTH_WALL_MARKER = '<!-- AUTH_WALL_SPLIT -->';

export function isCountryCode(value: string): value is CountryCode {
  return (ALLOWED_COUNTRIES as readonly string[]).includes(value);
}

export function isChartType(value: string): value is ChartType {
  return (ALLOWED_CHART_TYPES as readonly string[]).includes(value);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugifyAppName(
  name: string,
  storeId: string,
  platform: 'ios' | 'android' = 'ios',
): string {
  const cleanName = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const tag = platform === 'android' ? 'aos' : 'ios';
  const cleanId =
    platform === 'android'
      ? storeId
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48)
      : storeId.replace(/[^0-9]/g, '');
  return `${cleanName || `${tag}-app`}-${tag}-${cleanId || 'teardown'}`;
}

export function formatRankDelta(delta: number): {
  label: string;
  direction: 'new' | 'up' | 'down' | 'flat';
} {
  if (delta === 999) {
    return { label: 'NEW', direction: 'new' };
  }
  if (delta > 0) {
    return { label: `+${delta}`, direction: 'up' };
  }
  if (delta < 0) {
    return { label: `${delta}`, direction: 'down' };
  }
  return { label: '—', direction: 'flat' };
}

export function splitTeardownMarkdown(markdown: string): {
  publicMarkdown: string;
  gatedMarkdown: string;
  hasGate: boolean;
} {
  const index = markdown.indexOf(AUTH_WALL_MARKER);
  if (index === -1) {
    return {
      publicMarkdown: markdown.trim(),
      gatedMarkdown: '',
      hasGate: false,
    };
  }
  const publicMarkdown = markdown.slice(0, index).trim();
  const gatedMarkdown = markdown.slice(index + AUTH_WALL_MARKER.length).trim();
  return {
    publicMarkdown,
    gatedMarkdown,
    hasGate: gatedMarkdown.length > 0,
  };
}

export function computeArbitrageSignal(
  crossRegionRanks: Partial<Record<CountryCode, number>>,
): string | null {
  const strongMarkets = ALLOWED_COUNTRIES.filter(
    (c) => typeof crossRegionRanks[c] === 'number' && (crossRegionRanks[c] as number) <= 15,
  );
  const missingMarkets = ALLOWED_COUNTRIES.filter(
    (c) =>
      typeof crossRegionRanks[c] !== 'number' || (crossRegionRanks[c] as number) > 40,
  );

  if (strongMarkets.length >= 1 && missingMarkets.length >= 2) {
    const topStr = strongMarkets
      .slice(0, 2)
      .map((c) => `${c.toUpperCase()} #${crossRegionRanks[c]}`)
      .join(' / ');
    const gapStr = missingMarkets
      .slice(0, 2)
      .map((c) => c.toUpperCase())
      .join(', ');
    return `Strong in ${topStr} · Open gap in ${gapStr}`;
  }
  return null;
}

export function filterChartRows(
  rows: ChartRow[],
  filters: RadarFilters,
  savedIds?: ReadonlySet<string>,
): ChartRow[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const genreFilter = (filters.genre ?? 'all').trim();

  const filtered = rows.filter((row) => {
    if (row.country !== filters.country) return false;
    if (row.chartType !== filters.chartType) return false;
    if (
      filters.platform &&
      filters.platform !== 'all' &&
      row.app.platform !== filters.platform
    ) {
      return false;
    }
    if (filters.localOnly && row.app.backendDependency !== 'local_only') {
      return false;
    }
    if (
      filters.maxDifficulty !== null &&
      row.app.soloBuildDifficulty > filters.maxDifficulty
    ) {
      return false;
    }
    if (
      filters.monetization !== 'all' &&
      row.app.monetizationType !== filters.monetization
    ) {
      return false;
    }
    if (genreFilter && genreFilter !== 'all' && row.app.primaryGenre !== genreFilter) {
      return false;
    }
    if (filters.onlySaved && savedIds && !savedIds.has(row.app.id)) {
      return false;
    }
    if (filters.onlyRisingOrNew && row.rankDelta <= 0) {
      return false;
    }
    if (filters.onlyWithTeardown && !row.app.hasTeardown) {
      return false;
    }
    if (query) {
      const haystack = [
        row.app.name,
        row.app.developer,
        row.app.primaryGenre,
        row.app.storeId,
        row.arbitrageSignal ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'delta': {
        const scoreA = a.rankDelta === 999 ? 500 : a.rankDelta;
        const scoreB = b.rankDelta === 999 ? 500 : b.rankDelta;
        return scoreB - scoreA || a.rank - b.rank;
      }
      case 'difficulty':
        return a.app.soloBuildDifficulty - b.app.soloBuildDifficulty || a.rank - b.rank;
      case 'rating':
        return b.app.averageRating - a.app.averageRating || a.rank - b.rank;
      case 'rank':
      default:
        return a.rank - b.rank;
    }
  });
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function estimateReadMinutes(markdown: string): number {
  const cleaned = markdown.replace(/<!--[\s\S]*?-->/g, ' ').trim();
  if (!cleaned) return 1;
  const words = cleaned.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 210));
}

export function isPublishedTeardown(teardown: {
  status?: 'draft' | 'published';
}): boolean {
  return teardown.status === 'published';
}

export function extractMarkdownHeadings(
  markdown: string,
): Array<{ id: string; text: string }> {
  const lines = markdown.split(/\r?\n/);
  const headings: Array<{ id: string; text: string }> = [];
  for (const line of lines) {
    const match = line.match(/^##\s+(.+)$/);
    if (!match) continue;
    const text = match[1].trim();
    const id = text
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '');
    headings.push({ id: id || `section-${headings.length + 1}`, text });
  }
  return headings;
}

export type RadarPresetId = 'weekend_solo' | 'rising_teardowns' | 'upfront_gems';

export function applyRadarPreset(
  current: RadarFilters,
  preset: RadarPresetId,
): RadarFilters {
  const base: RadarFilters = {
    ...current,
    localOnly: false,
    maxDifficulty: null,
    monetization: 'all',
    genre: 'all',
    onlySaved: false,
    onlyRisingOrNew: false,
    onlyWithTeardown: false,
    searchQuery: '',
    sortBy: 'rank',
  };

  if (preset === 'weekend_solo') {
    return {
      ...base,
      localOnly: true,
      maxDifficulty: 4,
      sortBy: 'difficulty',
    };
  }
  if (preset === 'rising_teardowns') {
    return {
      ...base,
      onlyRisingOrNew: true,
      onlyWithTeardown: true,
      sortBy: 'delta',
    };
  }
  return {
    ...base,
    monetization: 'paid_upfront',
    onlyWithTeardown: true,
    sortBy: 'rating',
  };
}

const COUNTRY_MARKET_SCALE: Record<CountryCode, number> = {
  us: 1.0,
  jp: 0.58,
  gb: 0.34,
  de: 0.3,
  hk: 0.14,
  tw: 0.16,
};

const FX_TO_USD: Record<string, number> = {
  USD: 1,
  JPY: 1 / 152,
  GBP: 1.27,
  EUR: 1.08,
  HKD: 1 / 7.8,
  TWD: 1 / 32,
};

export function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 10_000) return `$${Math.round(amount / 1_000)}k`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}k`;
  return `$${Math.max(100, Math.round(amount / 100) * 100)}`;
}

/**
 * Deterministic Appfigures-style modeled monthly net revenue range (USD)
 * grounded in App Store chart rank curve, unit price / monetization model,
 * market size factor, and review depth. Always labeled as an estimate in UI.
 */
export function estimateMonthlyRevenueRange(params: {
  rank: number;
  price: number;
  currency?: string;
  monetizationType: MonetizationType;
  ratingCount: number;
  country: CountryCode;
}): RevenueEstimate {
  const rank = Math.max(1, Math.round(params.rank || 10));
  const fx = FX_TO_USD[(params.currency ?? 'USD').toUpperCase()] ?? 1;
  const rawPriceUsd = params.price > 0 ? params.price * fx : 0;
  // Subscription/freemium apps with $0 upfront typically realize ~$6-$12 blended monthly/annualized ARPU per paid conversion
  const effectiveUnitUsd =
    rawPriceUsd > 0
      ? Math.min(49.99, Math.max(1.99, rawPriceUsd))
      : params.monetizationType === 'subscription'
        ? 9.99
        : 6.99;

  // Power-law daily paid download curve for Top Paid/Grossing non-game iOS charts in US
  const baseDailyConversionsUs = 520 / Math.pow(rank, 0.72);
  const marketScale = COUNTRY_MARKET_SCALE[params.country] ?? 0.35;
  const ratingDepthMultiplier =
    params.ratingCount >= 25_000
      ? 1.22
      : params.ratingCount >= 8_000
        ? 1.08
        : params.ratingCount >= 1_500
          ? 0.96
          : 0.85;
  const recurringLift =
    params.monetizationType === 'subscription'
      ? 1.85
      : params.monetizationType === 'freemium_iap'
        ? 1.3
        : 1.0;

  // Net after ~15% Apple Small Business Program cut
  const midpointUsd =
    baseDailyConversionsUs *
    marketScale *
    ratingDepthMultiplier *
    recurringLift *
    effectiveUnitUsd *
    30 *
    0.85;

  const lowUsd = Math.max(500, Math.round((midpointUsd * 0.7) / 100) * 100);
  const highUsd = Math.max(lowUsd + 500, Math.round((midpointUsd * 1.35) / 100) * 100);

  return {
    lowUsd,
    highUsd,
    label: `${formatCompactUsd(lowUsd)}–${formatCompactUsd(highUsd)}/mo`,
  };
}

/**
 * Computes transparent indie solo break-even unit economics after Apple App Store commission
 * (defaults to 15% Small Business Program rate).
 */
export function computeIndieBreakEven(params: {
  priceUsd: number;
  targetMonthlyNetUsd: number;
  appleFeeRate?: number;
}): IndieBreakEvenResult {
  const appleFeeRate =
    typeof params.appleFeeRate === 'number' &&
    params.appleFeeRate >= 0 &&
    params.appleFeeRate < 0.9
      ? params.appleFeeRate
      : 0.15;
  const safePrice = Math.max(0.99, Number.isFinite(params.priceUsd) ? params.priceUsd : 4.99);
  const safeTarget = Math.max(
    100,
    Number.isFinite(params.targetMonthlyNetUsd) ? params.targetMonthlyNetUsd : 3000,
  );
  const netPerSaleUsd = Number((safePrice * (1 - appleFeeRate)).toFixed(2));
  const monthlyBuyersNeeded = Math.ceil(safeTarget / netPerSaleUsd);
  const dailyBuyersNeeded = Number((monthlyBuyersNeeded / 30).toFixed(1));

  return {
    netPerSaleUsd,
    monthlyBuyersNeeded,
    dailyBuyersNeeded,
    appleFeeRate,
  };
}

export function extractUniqueGenres(items: Array<{ primaryGenre: string }>): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const clean = item.primaryGenre.trim();
    if (clean) set.add(clean);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

