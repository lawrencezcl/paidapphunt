export type CountryCode = 'us' | 'jp' | 'gb' | 'de' | 'hk' | 'tw';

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

export interface AppRecord {
  id: string; // e.g., ios_1164801111
  platform: 'ios' | 'android';
  storeId: string;
  bundleId: string;
  name: string;
  developer: string;
  iconUrl: string;
  iconAccent: string; // Deterministic fallback accent hex if icon fails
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
  title: string;
  tldrSummary: string;
  targetPersona: string;
  moatType: string;
  payReasonTags: string[];
  painPoints: PainPoint[];
  techStack: TechStackBlueprint;
  markdownContent: string;
  groundingSources?: GroundingSource[];
  viewCount: number;
  voteWorthBuilding: number;
  voteTooCrowded: number;
  voteBuildingNow: number;
  publishedAt: string;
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

export interface RadarFilters {
  country: CountryCode;
  chartType: ChartType;
  localOnly: boolean;
  maxDifficulty: number | null; // e.g., 4 means <= 4
  monetization: MonetizationType | 'all';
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
