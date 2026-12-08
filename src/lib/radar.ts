import type {
  ChartRow,
  ChartType,
  CountryCode,
  RadarFilters,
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

export function slugifyAppName(name: string, storeId: string): string {
  const cleanName = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const cleanId = storeId.replace(/[^0-9]/g, '');
  return `${cleanName || 'ios-app'}-ios-${cleanId || 'teardown'}`;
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
): ChartRow[] {
  const query = filters.searchQuery.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (row.country !== filters.country) return false;
    if (row.chartType !== filters.chartType) return false;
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
