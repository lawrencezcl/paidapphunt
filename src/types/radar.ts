export type CountryCode = 'us' | 'jp' | 'gb' | 'de' | 'hk' | 'tw';

export type Platform = 'ios' | 'android';

export type PlatformFilter = 'all' | Platform;

export type ChartType = 'top_paid' | 'top_grossing_tools';

export type MonetizationType = 'paid_upfront' | 'subscription' | 'freemium_iap';

export type BackendDependency = 'local_only' | 'light_cloud' | 'heavy_backend';

export type VoteType = 'worth_building' | 'too_crowded' | 'building_now';

export type GithubCategoryTag =
  | 'local-db'
  | 'paywall-iap'
  | 'on-device-ai'
  | 'ui-kit'
  | 'audio-video';

export type TeardownStatus = 'draft' | 'published';

export interface AppRecord {
  id: string; // e.g., ios_1164801111
  platform: 'ios' | 'android';
  storeId: string;
  bundleId: string;
  name: string;
  developer: string;
  iconUrl: string;
  iconAccent: string; // Deterministic fallback accent hex if icon fails
  screenshots: string[]; // Official App Store screenshots
  storeUrl: string;
  primaryGenre: string;
  averageRating: number;
  ratingCount: number;
  fileSizeBytes: number;
  releaseDate: string;
  currentVersionReleaseDate: string;
  monetizationType: MonetizationType;
  soloBuildDifficulty: number; // 1 - 10
  backendDependency: BackendDependency;
  estimatedMvpWeeks: number;
  hasTeardown: boolean;
  teardownSlug?: string;
  descriptionSnippet?: string;
}

export interface DailyRanking {
  appId: string;
  country: CountryCode;
  chartType: ChartType;
  rank: number;
  rankDelta: number; // positive = rise, negative = drop, 999 = NEW
  price: number;
  currency: string;
  formattedPrice: string;
  snapshotDate: string;
}

export interface PainPoint {
  issue: string;
  userQuoteSummary: string;
  indieHijackAngle: string;
}

export interface TechStackBlueprint {
  framework: string;
  localStorage: string;
  keySystemApis: string[];
  matchedGithubRepos: string[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface TeardownRecord {
  id: string;
  appId: string;
  slug: string;
  status: TeardownStatus;
  title: string;
  tldrSummary: string;
  targetPersona: string;
  moatType: string;
  payReasonTags: string[];
  screenshots: string[];
  painPoints: PainPoint[];
  techStack: TechStackBlueprint;
  markdownContent: string;
  groundingSources?: GroundingSource[];
  aiModel?: string;
  aiGeneratedAt?: string;
  viewCount: number;
  voteWorthBuilding: number;
  voteTooCrowded: number;
  voteBuildingNow: number;
  publishedAt: string;
}

export interface AdminAuthStatus {
  configured: boolean;
  requiresSetup: boolean;
  authenticated: boolean;
}

export interface TeardownComment {
  id: string;
  teardownId: string;
  authorName: string;
  authorHandle: string;
  body: string;
  createdAt: string;
}

export interface GithubTool {
  repoFullName: string;
  htmlUrl: string;
  description: string;
  stars: number;
  recentStarGrowth: number;
  primaryLanguage: string;
  categoryTag: GithubCategoryTag;
  aiIndieUseCase: string;
  matchedTeardownSlugs: string[];
  lastSyncedAt: string;
}

export interface ChartRow extends DailyRanking {
  app: AppRecord;
  crossRegionRanks: Partial<Record<CountryCode, number>>;
  arbitrageSignal: string | null;
}

export interface CrossCountryMatrixRow {
  app: AppRecord;
  ranksByCountry: Partial<Record<CountryCode, number>>;
  pricesByCountry: Partial<Record<CountryCode, string>>;
  numericPriceUsdHint: number;
  coveredMarketsCount: number;
  bestRank: number;
  bestCountry: CountryCode;
  arbitrageSignal: string | null;
}

export interface RevenueEstimate {
  lowUsd: number;
  highUsd: number;
  label: string;
}

export interface IndieBreakEvenResult {
  netPerSaleUsd: number;
  monthlyBuyersNeeded: number;
  dailyBuyersNeeded: number;
  appleFeeRate: number;
}

export interface RadarFilters {
  country: CountryCode;
  chartType: ChartType;
  platform?: PlatformFilter;
  localOnly: boolean;
  maxDifficulty: number | null; // e.g., 4 means <= 4
  monetization: MonetizationType | 'all';
  genre?: string;
  onlySaved?: boolean;
  onlyRisingOrNew: boolean;
  onlyWithTeardown: boolean;
  searchQuery: string;
  sortBy: 'rank' | 'delta' | 'difficulty' | 'rating';
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  handle: string;
}

export interface NewsletterPreference {
  email: string;
  focusCountries: CountryCode[];
  onlyLocalFirstApps: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface SiteSettings {
  authWallEnabled: boolean;
  featuredAppSlug: string;
  defaultCountry: CountryCode;
  announcementText: string;
  announcementHref: string;
  seoTagline: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  target: string;
  detail: string;
  actor: string;
  createdAt: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  handle: string;
  createdAt: string;
  voteCount: number;
  commentCount: number;
}

export interface AdminOverviewStats {
  totalApps: number;
  iosApps: number;
  androidApps: number;
  editorialPublished: number;
  editorialDrafts: number;
  totalUsers: number;
  totalComments: number;
  totalSubscribers: number;
  totalVotes: number;
  totalViews: number;
  lastAppleSyncAt: string;
  lastGithubSyncAt: string;
  localOnlyPct: number;
  easySoloCount: number;
}

export type ScanTriggerSource = 'scheduled' | 'manual' | 'cron' | 'startup' | 'edge_auto';

export type ScanSignalKind = 'new_entry' | 'rank_surge' | 'price_shift' | 'top_mover';

export interface ScanSignalItem {
  id: string;
  kind: ScanSignalKind;
  appId: string;
  appName: string;
  developer: string;
  platform: Platform;
  iconUrl: string;
  iconAccent: string;
  slug: string;
  country: CountryCode;
  primaryGenre: string;
  rank: number;
  rankDelta: number;
  formattedPrice: string;
  soloBuildDifficulty: number;
  headline: string;
  detectedAt: string;
}

export interface ScanRunRecord {
  id: string;
  trigger: ScanTriggerSource;
  status: 'completed' | 'partial' | 'failed';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  marketsScanned: CountryCode[];
  appsRefreshed: number;
  newEntriesCount: number;
  rankMoversCount: number;
  githubReposSynced: number;
  summary: string;
}

export interface ScannerStatusResponse {
  intervalHours: number;
  cronExpression: string;
  utcSlots: string[];
  autoScanEnabled: boolean;
  isScanning: boolean;
  lastScanAt: string;
  nextScanAt: string;
  totalCompletedRuns: number;
  latestRun: ScanRunRecord | null;
  recentRuns: ScanRunRecord[];
  latestSignals: ScanSignalItem[];
}

export type CaseStudyPlatform = 'ios' | 'android' | 'cross_platform' | 'web_mobile';

export type CaseStudyMonetization =
  | 'paid_upfront'
  | 'subscription'
  | 'hybrid'
  | 'lifetime';

export type CaseStudyOrigin =
  | 'scheduled_4h'
  | 'manual_batch'
  | 'api_upload'
  | 'editorial';

export interface IndieCaseStudy {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  founderName: string;
  founderHandle: string;
  founderLocation: string;
  productName: string;
  productUrl: string;
  platform: CaseStudyPlatform;
  category: string;
  revenueLabel: string;
  monthlyRevenueUsd: number;
  monetizationModel: CaseStudyMonetization;
  buildTimeLabel: string;
  teamSize: string;
  techStack: string[];
  summary: string;
  keyTakeaways: string[];
  growthChannels: string[];
  markdownContent: string;
  thinkingSummary?: string;
  groundingSources: GroundingSource[];
  aiModel: string;
  batchId?: string;
  sourceOrigin: CaseStudyOrigin;
  status: TeardownStatus;
  readMinutes: number;
  viewCount: number;
  featured: boolean;
  publishedAt: string;
  createdAt: string;
}

export interface CaseStudyBatchRun {
  id: string;
  trigger: 'scheduled_4h' | 'manual_batch' | 'manual' | 'cron';
  status: 'completed' | 'partial' | 'failed';
  targetCount: number;
  searchedCount: number;
  polishedCount: number;
  publishedCount: number;
  aiModel: string;
  searchTheme: string;
  publishedSlugs: string[];
  startedAt: string;
  completedAt: string;
  durationMs: number;
  summary: string;
  error?: string;
}

export interface CasePipelineStatusResponse {
  intervalHours: number;
  batchSize: number;
  cronExpression: string;
  utcSlots: string[];
  autoBatchEnabled: boolean;
  isRunning: boolean;
  lastBatchAt: string;
  nextBatchAt: string;
  totalCasesPublished: number;
  totalCompletedBatches: number;
  aiModel: string;
  latestBatch: CaseStudyBatchRun | null;
  recentBatches: CaseStudyBatchRun[];
}


