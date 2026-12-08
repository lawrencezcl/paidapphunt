import type {
  AppRecord,
  AuthUser,
  ChartRow,
  ChartType,
  CountryCode,
  DailyRanking,
  GithubTool,
  GroundingSource,
  NewsletterPreference,
  PainPoint,
  TeardownComment,
  TechStackBlueprint,
  VoteType,
} from '../types/radar';

export interface ChartsResponse {
  country: CountryCode;
  chartType: ChartType;
  rows: ChartRow[];
  lastSyncedAt: string;
  totalTeardowns: number;
  syncedCount?: number;
}

export interface TeardownSummary {
  id: string;
  appId: string;
  slug: string;
  title: string;
  tldrSummary: string;
  payReasonTags: string[];
  viewCount: number;
  voteWorthBuilding: number;
  voteTooCrowded: number;
  voteBuildingNow: number;
  publishedAt: string;
  app: AppRecord;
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
    title: string;
    tldrSummary: string;
    targetPersona: string;
    moatType: string;
    payReasonTags: string[];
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
  getCharts: (country: CountryCode, chartType: ChartType) =>
    request<ChartsResponse>(
      `/api/charts?country=${encodeURIComponent(country)}&chartType=${encodeURIComponent(chartType)}`,
    ),

  syncCharts: (country: CountryCode, chartType: ChartType) =>
    request<ChartsResponse>('/api/charts/sync', {
      method: 'POST',
      body: JSON.stringify({ country, chartType }),
    }),

  listTeardowns: () =>
    request<{ teardowns: TeardownSummary[] }>('/api/teardowns'),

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
};
