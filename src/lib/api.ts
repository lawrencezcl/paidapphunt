import type { IntelligenceDashboardData } from './intelligence';
import type {
  AdminAuthStatus,
  AdminOverviewStats,
  AdminUserSummary,
  AppRecord,
  AuditLogEntry,
  AuthUser,
  BackendDependency,
  ChartRow,
  ChartType,
  CountryCode,
  CrossCountryMatrixRow,
  DailyRanking,
  GithubCategoryTag,
  GithubTool,
  GroundingSource,
  MonetizationType,
  NewsletterPreference,
  PainPoint,
  PlatformFilter,
  ScannerStatusResponse,
  ScanRunRecord,
  SiteSettings,
  TeardownComment,
  TeardownRecord,
  TeardownStatus,
  TechStackBlueprint,
  VoteType,
} from '../types/radar';

export interface QuickSearchResult {
  appId: string;
  name: string;
  developer: string;
  platform: 'ios' | 'android';
  primaryGenre: string;
  storeId: string;
  slug: string;
  iconUrl: string;
  iconAccent: string;
  averageRating: number;
  ratingCount: number;
  formattedPrice: string;
  soloBuildDifficulty: number;
}

export type AdminCatalogApp = AppRecord & {
  primaryPriceUsd: number;
  formattedPrice: string;
};

export interface AdminCatalogResponse {
  apps: AdminCatalogApp[];
  total: number;
  page: number;
  totalPages: number;
  genres: string[];
}

export interface AdminCommunityResponse {
  users: AdminUserSummary[];
  comments: Array<TeardownComment & { teardownTitle?: string }>;
  subscribers: NewsletterPreference[];
}

export interface AdminOverviewResponse {
  stats: AdminOverviewStats;
  auditLog: AuditLogEntry[];
  settings: SiteSettings;
}

export interface CatalogTotals {
  all: number;
  ios: number;
  android: number;
}

export interface ChartsResponse {
  country: CountryCode;
  chartType: ChartType;
  platform?: PlatformFilter;
  rows: ChartRow[];
  lastSyncedAt: string;
  totalTeardowns: number;
  catalogTotals?: CatalogTotals;
  syncedCount?: number;
}

export interface CrossCountryMatrixResponse {
  chartType: ChartType;
  platform?: PlatformFilter;
  rows: CrossCountryMatrixRow[];
  lastSyncedAt: string;
  totalTeardowns: number;
  catalogTotals?: CatalogTotals;
}

export interface TeardownSummary {
  id: string;
  appId: string;
  slug: string;
  status: TeardownStatus;
  title: string;
  tldrSummary: string;
  payReasonTags: string[];
  screenshots: string[];
  readMinutes: number;
  viewCount: number;
  voteWorthBuilding: number;
  voteTooCrowded: number;
  voteBuildingNow: number;
  publishedAt: string;
  isEditorialPick?: boolean;
  app: AppRecord;
}

export interface TeardownsListResponse {
  teardowns: TeardownSummary[];
  total: number;
  page: number;
  totalPages: number;
  platformCounts: CatalogTotals;
  genres: string[];
}

export interface TeardownDetailResponse {
  unlocked: boolean;
  userVote: VoteType | null;
  app: AppRecord;
  crossRegionPrices: DailyRanking[];
  comments: TeardownComment[];
  matchedTools: Array<Partial<GithubTool> & { repoFullName: string }>;
  teardown: {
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
    readMinutes: number;
    groundingSources: GroundingSource[];
    viewCount: number;
    voteWorthBuilding: number;
    voteTooCrowded: number;
    voteBuildingNow: number;
    publishedAt: string;
    publicMarkdown: string;
    hasGate: boolean;
    gatedMarkdown: string | null;
    painPoints: PainPoint[];
    painPointCount: number;
    techStack: TechStackBlueprint | null;
  };
}

export type AdminTeardownItem = TeardownRecord & { app: AppRecord };

export interface AdminTeardownPatch {
  status?: TeardownStatus;
  title?: string;
  tldrSummary?: string;
  targetPersona?: string;
  moatType?: string;
  payReasonTags?: string[];
  screenshots?: string[];
  markdownContent?: string;
  soloBuildDifficulty?: number;
  estimatedMvpWeeks?: number;
  backendDependency?: BackendDependency;
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (body as { error?: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body as T;
}

export const api = {
  getCharts: (
    country: CountryCode,
    chartType: ChartType,
    platform: PlatformFilter = 'all',
  ) =>
    request<ChartsResponse>(
      `/api/charts?country=${encodeURIComponent(country)}&chartType=${encodeURIComponent(chartType)}&platform=${encodeURIComponent(platform)}`,
    ),

  getCrossCountryMatrix: (
    chartType: ChartType,
    platform: PlatformFilter = 'all',
  ) =>
    request<CrossCountryMatrixResponse>(
      `/api/charts/matrix?chartType=${encodeURIComponent(chartType)}&platform=${encodeURIComponent(platform)}`,
    ),

  syncCharts: (country: CountryCode, chartType: ChartType) =>
    request<ChartsResponse>('/api/charts/sync', {
      method: 'POST',
      body: JSON.stringify({ country, chartType }),
    }),

  listTeardowns: (params?: {
    platform?: PlatformFilter;
    genre?: string;
    q?: string;
    onlyEasy?: boolean;
    savedIds?: string[];
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.platform && params.platform !== 'all') qs.set('platform', params.platform);
    if (params?.genre && params.genre !== 'all') qs.set('genre', params.genre);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.onlyEasy) qs.set('onlyEasy', 'true');
    if (params?.savedIds?.length) qs.set('savedIds', params.savedIds.join(','));
    if (params?.page && params.page > 1) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<TeardownsListResponse>(`/api/teardowns${suffix}`);
  },

  getTeardown: (slug: string, token?: string | null) =>
    request<TeardownDetailResponse>(
      `/api/teardowns/${encodeURIComponent(slug)}`,
      {},
      token,
    ),

  generateTeardown: (storeId: string, country: CountryCode) =>
    request<{ slug: string; title: string; app: AppRecord }>(
      '/api/teardowns/generate',
      {
        method: 'POST',
        body: JSON.stringify({ storeId, country }),
      },
    ),

  voteTeardown: (teardownId: string, voteType: VoteType, token: string) =>
    request<{
      voteWorthBuilding: number;
      voteTooCrowded: number;
      voteBuildingNow: number;
      userVote: VoteType;
    }>(
      `/api/teardowns/${encodeURIComponent(teardownId)}/vote`,
      {
        method: 'POST',
        body: JSON.stringify({ voteType }),
      },
      token,
    ),

  addComment: (teardownId: string, body: string, token: string) =>
    request<{ comment: TeardownComment }>(
      `/api/teardowns/${encodeURIComponent(teardownId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ body }),
      },
      token,
    ),

  getArsenal: () =>
    request<{ tools: GithubTool[]; lastSyncedAt: string }>('/api/arsenal'),

  syncArsenal: () =>
    request<{ tools: GithubTool[]; lastSyncedAt: string; syncedCount: number }>(
      '/api/arsenal/sync',
      { method: 'POST' },
    ),

  register: (email: string, password: string, name: string) =>
    request<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: (token: string) =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  getNewsletterStats: () =>
    request<{ subscriberCount: number }>('/api/newsletter/stats'),

  subscribeNewsletter: (
    email: string,
    focusCountries: CountryCode[],
    onlyLocalFirstApps: boolean,
  ) =>
    request<{ subscription: NewsletterPreference; subscriberCount: number }>(
      '/api/newsletter/subscribe',
      {
        method: 'POST',
        body: JSON.stringify({ email, focusCountries, onlyLocalFirstApps }),
      },
    ),

  // Admin Studio APIs
  getAdminStatus: (adminToken?: string | null) =>
    request<AdminAuthStatus>('/api/admin/status', {}, adminToken),

  bootstrapAdmin: (passcode: string) =>
    request<{ token: string }>('/api/admin/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  loginAdmin: (passcode: string) =>
    request<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  logoutAdmin: (adminToken: string) =>
    request<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }, adminToken),

  getAdminTeardowns: (adminToken: string) =>
    request<{ teardowns: AdminTeardownItem[]; catalogApps: AppRecord[] }>(
      '/api/admin/teardowns',
      {},
      adminToken,
    ),

  runAdminAnalysis: (
    storeId: string,
    country: CountryCode,
    adminToken: string,
  ) =>
    request<{ teardown: AdminTeardownItem }>(
      '/api/admin/analyze',
      {
        method: 'POST',
        body: JSON.stringify({ storeId, country }),
      },
      adminToken,
    ),

  updateAdminTeardown: (
    id: string,
    patch: AdminTeardownPatch,
    adminToken: string,
  ) =>
    request<{ teardown: AdminTeardownItem }>(
      `/api/admin/teardowns/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      adminToken,
    ),

  refreshAdminScreenshots: (
    id: string,
    country: CountryCode,
    adminToken: string,
  ) =>
    request<{ teardown: AdminTeardownItem; fetchedCount: number }>(
      `/api/admin/teardowns/${encodeURIComponent(id)}/refresh-screenshots`,
      {
        method: 'POST',
        body: JSON.stringify({ country }),
      },
      adminToken,
    ),

  deleteAdminTeardown: (id: string, adminToken: string) =>
    request<{ ok: boolean }>(
      `/api/admin/teardowns/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      adminToken,
    ),

  // Intelligence Big Screen, Global Command Search & Site Settings
  getIntelligence: (params?: {
    platform?: PlatformFilter;
    country?: CountryCode | 'all';
    genre?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.platform && params.platform !== 'all') qs.set('platform', params.platform);
    if (params?.country && params.country !== 'all') qs.set('country', params.country);
    if (params?.genre && params.genre !== 'all') qs.set('genre', params.genre);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<IntelligenceDashboardData>(`/api/intelligence${suffix}`);
  },

  searchCatalog: (q: string, limit = 12) =>
    request<{ results: QuickSearchResult[] }>(
      `/api/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),

  getSiteSettings: () => request<{ settings: SiteSettings }>('/api/settings'),

  getScannerStatus: () => request<ScannerStatusResponse>('/api/scanner/status'),

  triggerMarketScan: (trigger: 'manual' | 'scheduled' = 'manual') =>
    request<{ run: ScanRunRecord; status: ScannerStatusResponse }>(
      '/api/scanner/run',
      {
        method: 'POST',
        body: JSON.stringify({ trigger }),
      },
    ),

  updateAdminScanner: (
    patch: { autoScanEnabled: boolean },
    adminToken: string,
  ) =>
    request<ScannerStatusResponse>(
      '/api/admin/scanner',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      adminToken,
    ),

  // Enterprise Admin Operations
  getAdminOverview: (adminToken: string) =>
    request<AdminOverviewResponse>('/api/admin/overview', {}, adminToken),

  getAdminCatalog: (
    params: {
      platform?: PlatformFilter;
      genre?: string;
      backend?: BackendDependency | 'all';
      q?: string;
      page?: number;
      limit?: number;
    },
    adminToken: string,
  ) => {
    const qs = new URLSearchParams();
    if (params.platform && params.platform !== 'all') qs.set('platform', params.platform);
    if (params.genre && params.genre !== 'all') qs.set('genre', params.genre);
    if (params.backend && params.backend !== 'all') qs.set('backend', params.backend);
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.page && params.page > 1) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<AdminCatalogResponse>(`/api/admin/catalog${suffix}`, {}, adminToken);
  },

  updateAdminApp: (
    appId: string,
    patch: {
      soloBuildDifficulty?: number;
      estimatedMvpWeeks?: number;
      backendDependency?: BackendDependency;
      monetizationType?: MonetizationType;
      primaryGenre?: string;
      descriptionSnippet?: string;
      priceUsd?: number;
    },
    adminToken: string,
  ) =>
    request<{ app: AdminCatalogApp }>(
      `/api/admin/apps/${encodeURIComponent(appId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      adminToken,
    ),

  bulkUpdateAdminApps: (
    appIds: string[],
    patch: { backendDependency?: BackendDependency; soloBuildDifficulty?: number },
    adminToken: string,
  ) =>
    request<{ updatedCount: number }>(
      '/api/admin/apps/bulk',
      {
        method: 'POST',
        body: JSON.stringify({ appIds, ...patch }),
      },
      adminToken,
    ),

  promoteAdminTeardown: (appId: string, adminToken: string) =>
    request<{ teardown: AdminTeardownItem }>(
      '/api/admin/teardowns/promote',
      {
        method: 'POST',
        body: JSON.stringify({ appId }),
      },
      adminToken,
    ),

  getAdminCommunity: (adminToken: string) =>
    request<AdminCommunityResponse>('/api/admin/community', {}, adminToken),

  deleteAdminComment: (commentId: string, adminToken: string) =>
    request<{ ok: boolean }>(
      `/api/admin/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' },
      adminToken,
    ),

  addAdminArsenalTool: (
    input: {
      repoFullName: string;
      description: string;
      primaryLanguage: string;
      categoryTag: GithubCategoryTag;
      aiIndieUseCase: string;
      stars?: number;
    },
    adminToken: string,
  ) =>
    request<{ tool: GithubTool }>(
      '/api/admin/arsenal',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      adminToken,
    ),

  deleteAdminArsenalTool: (repoFullName: string, adminToken: string) =>
    request<{ ok: boolean }>(
      `/api/admin/arsenal/${encodeURIComponent(repoFullName)}`,
      { method: 'DELETE' },
      adminToken,
    ),

  updateAdminSettings: (
    patch: Partial<SiteSettings> & { newPasscode?: string },
    adminToken: string,
  ) =>
    request<{ settings: SiteSettings }>(
      '/api/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      adminToken,
    ),
};
