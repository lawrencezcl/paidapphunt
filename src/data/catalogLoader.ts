import rawCatalogJson from './catalog1000.json';
import {
  SEED_APPS,
  SEED_GITHUB_TOOLS,
  SEED_RANKINGS,
  SEED_SNAPSHOT_DATE,
  SEED_TEARDOWNS,
} from './seedCatalog';
import { isPublishedTeardown, slugifyAppName } from '../lib/radar';
import type {
  AppRecord,
  ChartType,
  CountryCode,
  DailyRanking,
  GithubTool,
} from '../types/radar';

interface RawCatalogEntry extends Omit<AppRecord, 'hasTeardown' | 'teardownSlug'> {
  usPrice: number;
  usFormattedPrice: string;
  rankDelta: number;
  markets: Partial<Record<CountryCode, number>>;
}

const CURRENCY_CFG: Record<CountryCode, { currency: string; symbol: string; rate: number }> = {
  us: { currency: 'USD', symbol: '$', rate: 1 },
  jp: { currency: 'JPY', symbol: '¥', rate: 152 },
  gb: { currency: 'GBP', symbol: '£', rate: 0.79 },
  de: { currency: 'EUR', symbol: '€', rate: 0.92 },
  hk: { currency: 'HKD', symbol: 'HK$', rate: 7.8 },
  tw: { currency: 'TWD', symbol: 'NT$', rate: 32 },
};

function formatMarketPrice(
  usPrice: number,
  usFormatted: string,
  country: CountryCode,
): { price: number; currency: string; formattedPrice: string } {
  if (usPrice <= 0) {
    return {
      price: 0,
      currency: CURRENCY_CFG[country].currency,
      formattedPrice: usFormatted === 'Free' ? 'Free (IAP)' : usFormatted,
    };
  }
  if (country === 'us') {
    return {
      price: usPrice,
      currency: 'USD',
      formattedPrice: usFormatted || `$${usPrice.toFixed(2)}`,
    };
  }
  const cfg = CURRENCY_CFG[country];
  const raw = usPrice * cfg.rate;
  if (country === 'jp') {
    const rounded = Math.max(100, Math.round(raw / 50) * 50);
    return { price: rounded, currency: cfg.currency, formattedPrice: `¥${rounded.toLocaleString('en-US')}` };
  }
  if (country === 'tw') {
    const rounded = Math.max(30, Math.round(raw / 10) * 10);
    return { price: rounded, currency: cfg.currency, formattedPrice: `NT$${rounded}` };
  }
  if (country === 'hk') {
    const rounded = Math.max(8, Math.round(raw));
    return { price: rounded, currency: cfg.currency, formattedPrice: `HK$${rounded}` };
  }
  const rounded = Number((Math.floor(raw) + 0.99).toFixed(2));
  return { price: rounded, currency: cfg.currency, formattedPrice: `${cfg.symbol}${rounded.toFixed(2)}` };
}

export const EXTRA_ANDROID_GITHUB_TOOLS: GithubTool[] = [
  {
    repoFullName: 'cashapp/sqldelight',
    htmlUrl: 'https://github.com/cashapp/sqldelight',
    description: 'Generates typesafe Kotlin APIs from SQLite statements for offline-first Android & KMP apps.',
    stars: 6420,
    recentStarGrowth: 112,
    primaryLanguage: 'Kotlin',
    categoryTag: 'local-db',
    aiIndieUseCase: 'Drop-in zero-server SQLite engine for Android paid utilities, habit trackers, and offline finance ledgers.',
    matchedTeardownSlugs: [],
    lastSyncedAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
  },
  {
    repoFullName: 'RevenueCat/purchases-android',
    htmlUrl: 'https://github.com/RevenueCat/purchases-android',
    description: 'Google Play Billing Library wrapper for subscriptions, lifetime unlocks, and paywall experiments.',
    stars: 1180,
    recentStarGrowth: 64,
    primaryLanguage: 'Kotlin',
    categoryTag: 'paywall-iap',
    aiIndieUseCase: 'Eliminates Play Billing v7 receipt verification boilerplate when monetizing Android indie utilities.',
    matchedTeardownSlugs: [],
    lastSyncedAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
  },
  {
    repoFullName: 'coil-kt/coil',
    htmlUrl: 'https://github.com/coil-kt/coil',
    description: 'Fast, Kotlin-first image loading library built on Coroutines and Jetpack Compose.',
    stars: 11400,
    recentStarGrowth: 185,
    primaryLanguage: 'Kotlin',
    categoryTag: 'ui-kit',
    aiIndieUseCase: 'Powers lag-free media galleries, camera editors, and offline reference catalogs on Android.',
    matchedTeardownSlugs: [],
    lastSyncedAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
  },
];

function buildFull1000Catalog(): {
  apps: AppRecord[];
  rankings: DailyRanking[];
  githubTools: GithubTool[];
} {
  const rawEntries = rawCatalogJson as unknown as RawCatalogEntry[];
  const publishedSeedSlugByAppId = new Map<string, string>();
  for (const td of SEED_TEARDOWNS) {
    if (isPublishedTeardown(td)) {
      publishedSeedSlugByAppId.set(td.appId, td.slug);
    }
  }

  // 1. Build exact 500 iOS apps (preserving flagship SEED_APPS first)
  const iosMap = new Map<string, AppRecord>();
  for (const seedApp of SEED_APPS) {
    if (seedApp.platform !== 'ios') continue;
    const slug =
      publishedSeedSlugByAppId.get(seedApp.id) ||
      slugifyAppName(seedApp.name, seedApp.storeId, 'ios');
    iosMap.set(seedApp.id, {
      ...seedApp,
      hasTeardown: true,
      teardownSlug: slug,
    });
  }

  const rawById = new Map<string, RawCatalogEntry>();
  for (const entry of rawEntries) {
    rawById.set(entry.id, entry);
    if (entry.platform === 'ios' && iosMap.size < 500 && !iosMap.has(entry.id)) {
      const slug = slugifyAppName(entry.name, entry.storeId, 'ios');
      iosMap.set(entry.id, {
        id: entry.id,
        platform: 'ios',
        storeId: entry.storeId,
        bundleId: entry.bundleId,
        name: entry.name,
        developer: entry.developer,
        iconUrl: entry.iconUrl,
        iconAccent: entry.iconAccent,
        screenshots: entry.screenshots,
        storeUrl: entry.storeUrl,
        primaryGenre: entry.primaryGenre,
        averageRating: entry.averageRating,
        ratingCount: entry.ratingCount,
        fileSizeBytes: entry.fileSizeBytes,
        releaseDate: entry.releaseDate,
        currentVersionReleaseDate: entry.currentVersionReleaseDate,
        monetizationType: entry.monetizationType,
        soloBuildDifficulty: entry.soloBuildDifficulty,
        backendDependency: entry.backendDependency,
        estimatedMvpWeeks: entry.estimatedMvpWeeks,
        hasTeardown: true,
        teardownSlug: slug,
        descriptionSnippet: entry.descriptionSnippet,
      });
    }
  }

  // 2. Build exact 500 Android (AOS) apps
  const aosMap = new Map<string, AppRecord>();
  for (const entry of rawEntries) {
    if (entry.platform === 'android' && aosMap.size < 500 && !aosMap.has(entry.id)) {
      const slug = slugifyAppName(entry.name, entry.storeId, 'android');
      aosMap.set(entry.id, {
        id: entry.id,
        platform: 'android',
        storeId: entry.storeId,
        bundleId: entry.bundleId,
        name: entry.name,
        developer: entry.developer,
        iconUrl: entry.iconUrl,
        iconAccent: entry.iconAccent,
        screenshots: entry.screenshots,
        storeUrl: entry.storeUrl,
        primaryGenre: entry.primaryGenre,
        averageRating: entry.averageRating,
        ratingCount: entry.ratingCount,
        fileSizeBytes: entry.fileSizeBytes,
        releaseDate: entry.releaseDate,
        currentVersionReleaseDate: entry.currentVersionReleaseDate,
        monetizationType: entry.monetizationType,
        soloBuildDifficulty: entry.soloBuildDifficulty,
        backendDependency: entry.backendDependency,
        estimatedMvpWeeks: entry.estimatedMvpWeeks,
        hasTeardown: true,
        teardownSlug: slug,
        descriptionSnippet: entry.descriptionSnippet,
      });
    }
  }

  const apps: AppRecord[] = [...iosMap.values(), ...aosMap.values()];
  const validAppIds = new Set(apps.map((a) => a.id));

  // 3. Build rankings: preserve curated SEED_RANKINGS, then generate market rankings for all remaining catalog apps
  const rankings: DailyRanking[] = SEED_RANKINGS.filter((r) => validAppIds.has(r.appId));
  const existingKeys = new Set(
    rankings.map((r) => `${r.appId}:${r.country}:${r.chartType}`),
  );

  // Track next available rank per (platform, country, chartType) so ranks stay strictly ordered & dense
  const nextRankCounter = new Map<string, number>();
  for (const r of rankings) {
    const app = iosMap.get(r.appId) ?? aosMap.get(r.appId);
    if (!app) continue;
    const key = `${app.platform}:${r.country}:${r.chartType}`;
    const cur = nextRankCounter.get(key) ?? 0;
    if (r.rank > cur) nextRankCounter.set(key, r.rank);
  }

  for (const app of apps) {
    const raw = rawById.get(app.id);
    if (!raw) continue;
    const chartType: ChartType =
      app.monetizationType === 'paid_upfront' ? 'top_paid' : 'top_grossing_tools';
    const marketEntries = Object.entries(raw.markets) as Array<[CountryCode, number]>;
    for (const [country] of marketEntries) {
      const dedupKey = `${app.id}:${country}:${chartType}`;
      if (existingKeys.has(dedupKey)) continue;
      existingKeys.add(dedupKey);

      const rankKey = `${app.platform}:${country}:${chartType}`;
      const rank = (nextRankCounter.get(rankKey) ?? 0) + 1;
      nextRankCounter.set(rankKey, rank);

      const pricing = formatMarketPrice(raw.usPrice, raw.usFormattedPrice, country);
      rankings.push({
        appId: app.id,
        country,
        chartType,
        rank,
        rankDelta: raw.rankDelta,
        price: pricing.price,
        currency: pricing.currency,
        formattedPrice: pricing.formattedPrice,
        snapshotDate: SEED_SNAPSHOT_DATE,
      });
    }
  }

  // Merge GitHub tools (iOS + Android repos)
  const toolByName = new Map<string, GithubTool>();
  for (const t of [...SEED_GITHUB_TOOLS, ...EXTRA_ANDROID_GITHUB_TOOLS]) {
    toolByName.set(t.repoFullName.toLowerCase(), t);
  }

  return {
    apps,
    rankings,
    githubTools: Array.from(toolByName.values()),
  };
}

export const FULL_CATALOG = buildFull1000Catalog();
