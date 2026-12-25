export type Locale = 'zh' | 'en';
export type RegionCode = 'all' | 'na' | 'latam' | 'eu' | 'mea' | 'apac';
export type ChartChannel = 'paid' | 'grossing' | 'free';
export type GenreKey =
  | 'all'
  | '6007' // Productivity
  | '6002' // Utilities
  | '6008' // Photo & Video
  | '6013' // Health & Fitness
  | '6000' // Business
  | '6015' // Finance
  | '6011' // Music
  | '6017'; // Education

export type HeatLens = 'price' | 'reach' | 'rating' | 'arcs';
export type ActiveTab = 'globe' | 'directory' | 'saved' | 'teardowns' | 'search' | 'submit';

export interface ChartRow {
  /** 1-based rank */
  r: number;
  /** Apple trackId */
  id: string;
  /** Verbatim formatted local price string (e.g. ¥1,980, 8,99 €) */
  p: string;
  /** Approximate USD equivalent for cross-country comparison */
  usd: number;
  /** Local ISO currency code */
  cur: string;
  /** Rank delta vs previous day (+N up, -N down, 0 flat, 'new' new entry, null no baseline) */
  d: number | 'new' | null;
}

export interface MarketRecord {
  code: string;
  iso: string;
  region: Exclude<RegionCode, 'all'>;
  zh: string;
  en: string;
  lat: number;
  lon: number;
  cur: string;
  charts: Record<string, ChartRow[]>;
}

export interface AppMeta {
  id: string;
  name: string;
  developer: string;
  icon: string;
  screenshots: string[];
  genreId: string;
  genreName: string;
  rating: number | null;
  ratingCount: number;
  ratingDelta: number | null;
  sizeMb: number | null;
  version: string;
  releaseDate: string;
  updatedDate: string;
  usPrice: number;
  usFormattedPrice: string;
  storeUrl: string;
  description: string;
  hasLookup: boolean;
}

export interface GlobalSnapshot {
  schemaVersion: number;
  fetchedAt: string;
  fetchedDate: string;
  previousDate: string | null;
  source: string;
  fxDate: string;
  countryCount: number;
  uniqueAppCount: number;
  feedsOk: number;
  feedsTotal: number;
  markets: Record<string, MarketRecord>;
  apps: Record<string, AppMeta>;
}

export interface AppAppearance {
  countryKey: string;
  countryCode: string;
  countryZh: string;
  countryEn: string;
  chartKey: string;
  rank: number;
  priceLabel: string;
  priceUsd: number;
  delta: number | 'new' | null;
}

export interface DirectoryEntry {
  app: AppMeta;
  chartKey: string;
  bestRank: number;
  countryCount: number;
  avgPriceUsd: number;
  minPriceUsd: number;
  maxPriceUsd: number;
  countries: string[];
  appearances: AppAppearance[];
}

export interface SyncRiser {
  id: string;
  name: string;
  countryCode: string;
  chartKey: string;
  rank: number;
  delta: number;
  priceLabel: string;
}

export interface SyncHistoryEntry {
  date: string;
  fetchedAt: string;
  durationMs: number;
  countryCount: number;
  feedsOk: number;
  feedsTotal: number;
  totalRows: number;
  uniqueApps: number;
  newEntries: number;
  rankMovers: number;
  hasBaseline: boolean;
  avgPaidUsd: number;
  topRisers: SyncRiser[];
}

export interface TeardownIndexItem {
  slug: string;
  title: string;
  appId: string;
  appName: string;
  developer: string;
  genreId: string;
  genreLabel: string;
  date: string;
  summary: string;
  wordCount: number;
  /** Auto-assigned tag ids (genre / feature / topic) from scripts/build-tags.mjs */
  tags?: string[];
}

export interface TeardownTocItem {
  id: string;
  label: string;
}

export interface TeardownQuickRead {
  pricing: string;
  moat: string;
  lessons: string[];
  dataScope: string;
}

export interface TeardownArticle extends TeardownIndexItem {
  html: string;
  toc?: TeardownTocItem[];
  quickRead?: TeardownQuickRead;
}

export interface TagMeta {
  id: string;
  labelZh: string;
  labelEn: string;
  group: 'genre' | 'price' | 'reach' | 'quality' | 'feature' | 'topic';
  count: number;
  indexable: boolean;
  /** Number of teardown articles carrying this tag (only present for topic tags) */
  articleCount?: number;
}

export interface TagsPayload {
  generatedAt: string;
  totalApps: number;
  totalTeardowns?: number;
  tags: TagMeta[];
  appTags: Record<string, string[]>;
  inverted: Record<string, string[]>;
  /** slug -> tag ids assigned to the article */
  teardownTags?: Record<string, string[]>;
  /** tagId -> article slugs carrying that tag */
  teardownInverted?: Record<string, string[]>;
}
