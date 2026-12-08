import { FULL_CATALOG } from '../../src/data/catalogLoader';
import {
  SEED_COMMENTS,
  SEED_SNAPSHOT_DATE,
  SEED_TEARDOWNS,
} from '../../src/data/seedCatalog';
import {
  ALLOWED_COUNTRIES,
  AUTH_WALL_MARKER,
  COUNTRY_META,
  computeArbitrageSignal,
  estimateReadMinutes,
  isChartType,
  isCountryCode,
  isPublishedTeardown,
  isSafeHttpUrl,
  slugifyAppName,
  splitTeardownMarkdown,
} from '../../src/lib/radar';
import { buildIntelligenceDashboard } from '../../src/lib/intelligence';
import {
  computeNextFourHourSlot,
  computeScanDeltaSignals,
  FOUR_HOUR_UTC_SLOTS,
  isScanDue,
  SCAN_CRON_EXPRESSION,
  SCAN_INTERVAL_HOURS,
} from '../../src/lib/scheduler';
import {
  enrichEditorialTeardown,
  synthesizeDetailedTeardown,
} from '../../src/lib/teardownSynthesizer';
import { SEED_CASE_STUDIES } from '../../src/data/seedCaseStudies';
import {
  CASE_BATCH_SIZE,
  CASE_CATEGORIES,
  computeCaseStudyMetrics,
  deduplicateCaseCandidates,
  filterCaseStudies,
  normalizeCaseStudyInput,
  parseRevenueUsd,
  type RawCaseStudyInput,
} from '../../src/lib/caseStudies';
import type {
  AdminOverviewStats,
  AdminUserSummary,
  AppRecord,
  AuditLogEntry,
  AuthUser,
  BackendDependency,
  CasePipelineStatusResponse,
  CaseStudyBatchRun,
  CaseStudyMonetization,
  CaseStudyPlatform,
  ChartType,
  CountryCode,
  CrossCountryMatrixRow,
  DailyRanking,
  GithubCategoryTag,
  GithubTool,
  GroundingSource,
  IndieCaseStudy,
  MonetizationType,
  NewsletterPreference,
  PlatformFilter,
  ScannerStatusResponse,
  ScanRunRecord,
  ScanSignalItem,
  ScanTriggerSource,
  SiteSettings,
  TeardownComment,
  TeardownRecord,
  TeardownStatus,
  VoteType,
} from '../../src/types/radar';

interface EdgeEnv {
  GEMINI_API_KEY?: string;
  GITHUB_PUBLIC_READ_TOKEN?: string;
  AUTH_SECRET?: string;
  ADMIN_PASSCODE?: string;
  CRON_SECRET?: string;
}

interface PagesContext {
  request: Request;
  env: EdgeEnv;
  waitUntil?: (promise: Promise<unknown>) => void;
}

// Per-isolate warm cache initialized from full 1,000-app (500 iOS + 500 Android) catalog
const state = {
  apps: structuredClone(FULL_CATALOG.apps) as AppRecord[],
  rankings: structuredClone(FULL_CATALOG.rankings) as DailyRanking[],
  teardowns: structuredClone(SEED_TEARDOWNS) as TeardownRecord[],
  githubTools: structuredClone(FULL_CATALOG.githubTools) as GithubTool[],
  comments: structuredClone(SEED_COMMENTS) as TeardownComment[],
  users: new Map<string, AuthUser & { passHash: string; salt: string; createdAt: string }>(),
  votes: new Map<string, Map<string, VoteType>>(),
  subscriptions: new Map<string, NewsletterPreference>(),
  adminPassHash: '' as string,
  adminPassSalt: '' as string,
  lastAppleSyncAt: `${SEED_SNAPSHOT_DATE}T02:00:00Z`,
  lastGithubSyncAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
  autoScanEnabled: true,
  isScanning: false,
  lastScanAt: `${SEED_SNAPSHOT_DATE}T04:00:00Z`,
  scanHistory: [
    {
      id: 'scan_edge_init',
      trigger: 'scheduled' as ScanTriggerSource,
      status: 'completed' as const,
      startedAt: `${SEED_SNAPSHOT_DATE}T03:59:53Z`,
      completedAt: `${SEED_SNAPSHOT_DATE}T04:00:00Z`,
      durationMs: 7420,
      marketsScanned: ['us', 'jp', 'gb', 'de', 'hk', 'tw'] as CountryCode[],
      appsRefreshed: 120,
      newEntriesCount: 6,
      rankMoversCount: 14,
      githubReposSynced: 12,
      summary: 'Scheduled 4h baseline sweep across 6 high-ARPU storefronts (US/JP/GB/DE/HK/TW).',
    },
  ] as ScanRunRecord[],
  latestScanSignals: computeScanDeltaSignals(
    FULL_CATALOG.rankings,
    FULL_CATALOG.rankings,
    FULL_CATALOG.apps,
    `${SEED_SNAPSHOT_DATE}T04:00:00Z`,
    14,
  ) as ScanSignalItem[],
  settings: {
    authWallEnabled: true,
    featuredAppSlug: 'autosleep-track-sleep-on-watch-1164801111',
    defaultCountry: 'us' as CountryCode,
    announcementText: '',
    announcementHref: '/insights',
    seoTagline: 'Global Paid iOS & Android App Intelligence & Forensic Teardown Library',
    updatedAt: `${SEED_SNAPSHOT_DATE}T02:00:00Z`,
  } as SiteSettings,
  auditLog: [
    {
      id: 'aud_seed_1',
      action: 'CATALOG_INIT',
      target: '1,000 Paid Apps',
      detail: 'Loaded 500 iOS + 500 Android paid apps across 6 high-ARPU storefronts',
      actor: 'system',
      createdAt: `${SEED_SNAPSHOT_DATE}T02:00:00Z`,
    },
    {
      id: 'aud_seed_2',
      action: 'TEARDOWN_ENGINE',
      target: 'Forensic Synthesizer',
      detail: '6-section teardown engine online for 100% of catalog apps',
      actor: 'system',
      createdAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
    },
  ] as AuditLogEntry[],
  caseStudies: structuredClone(SEED_CASE_STUDIES) as IndieCaseStudy[],
  autoCaseBatchEnabled: true,
  isCaseBatchRunning: false,
  lastCaseBatchAt: `${SEED_SNAPSHOT_DATE}T04:00:00Z`,
  caseBatchHistory: [
    {
      id: 'casebatch_edge_init',
      trigger: 'scheduled_4h' as const,
      status: 'completed' as const,
      startedAt: `${SEED_SNAPSHOT_DATE}T03:58:10Z`,
      completedAt: `${SEED_SNAPSHOT_DATE}T04:00:00Z`,
      durationMs: 110_000,
      targetCount: CASE_BATCH_SIZE,
      searchedCount: 14,
      polishedCount: 10,
      publishedCount: 10,
      searchTheme: 'Paid iOS & Android Solo Developer Success Baseline',
      aiModel: 'gemini-4-hydrogen (Thinking HIGH)',
      publishedSlugs: SEED_CASE_STUDIES.map((c) => c.slug),
      summary: 'Published 10 verified indie developer case studies with unit economics, tech stacks, and growth playbooks.',
    },
  ] as CaseStudyBatchRun[],
};

let edgeScanPromise: Promise<ScanRunRecord> | null = null;
let edgeCaseThemeIdx = 0;

function getEdgeCasePipelineStatus(): CasePipelineStatusResponse {
  return {
    intervalHours: SCAN_INTERVAL_HOURS,
    cronExpression: SCAN_CRON_EXPRESSION,
    utcSlots: FOUR_HOUR_UTC_SLOTS,
    batchSize: CASE_BATCH_SIZE,
    autoBatchEnabled: state.autoCaseBatchEnabled,
    isRunning: state.isCaseBatchRunning,
    lastBatchAt: state.lastCaseBatchAt,
    nextBatchAt: computeNextFourHourSlot(Date.now()),
    totalCasesPublished: state.caseStudies.filter((c) => c.status === 'published').length,
    totalCompletedBatches: state.caseBatchHistory.filter((b) => b.status !== 'failed').length,
    aiModel: 'gemini-4-hydrogen (Thinking HIGH + Google Search)',
    latestBatch: state.caseBatchHistory[0] ?? null,
    recentBatches: state.caseBatchHistory.slice(0, 12),
  };
}

function upsertEdgeCaseStudies(incoming: IndieCaseStudy[]): IndieCaseStudy[] {
  const saved: IndieCaseStudy[] = [];
  for (const item of incoming) {
    const idx = state.caseStudies.findIndex(
      (c) =>
        c.slug.toLowerCase() === item.slug.toLowerCase() ||
        c.productName.trim().toLowerCase() === item.productName.trim().toLowerCase(),
    );
    if (idx >= 0) {
      const prev = state.caseStudies[idx];
      const merged = { ...item, id: prev.id, slug: prev.slug, viewCount: Math.max(prev.viewCount, item.viewCount) };
      state.caseStudies[idx] = merged;
      saved.push(merged);
    } else {
      state.caseStudies.unshift(item);
      saved.push(item);
    }
  }
  return saved;
}

async function callEdgeGemini(
  apiKey: string,
  payload: Record<string, unknown>,
): Promise<{ text: string; groundingSources: GroundingSource[] }> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('')
    .trim();
  const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const groundingSources: GroundingSource[] = [];
  for (const c of chunks) {
    const uri = c.web?.uri?.trim();
    const title = c.web?.title?.trim();
    if (uri && title && !seen.has(uri)) {
      seen.add(uri);
      groundingSources.push({ title, uri });
    }
  }
  return { text, groundingSources: groundingSources.slice(0, 8) };
}

async function polishEdgeCaseWithThinking(
  apiKey: string,
  rawInput: RawCaseStudyInput & { rawNotes?: unknown },
  opts?: { sourceOrigin?: IndieCaseStudy['sourceOrigin']; batchId?: string; groundingSources?: GroundingSource[] },
): Promise<IndieCaseStudy> {
  const productName = String(rawInput.productName ?? '').trim();
  const founderName = String(rawInput.founderName ?? '').trim();
  if (!productName || !founderName) {
    throw new Error('productName and founderName are required for Thinking API polishing.');
  }
  const rawNotes = String(rawInput.rawNotes ?? rawInput.markdownContent ?? rawInput.summary ?? '').trim();
  const prompt = `Polish and expand this indie developer success case study into a publication-grade 5-section Markdown article with unit economics table, growth playbook, tech stack, and thinkingSummary.
Product: ${productName} | Founder: ${founderName} | Platform: ${String(rawInput.platform ?? 'ios')} | Revenue: ${String(rawInput.revenueLabel ?? '$10K/mo')}
Notes: ${rawNotes || 'Analyze monetization math, zero-CAC distribution, technical moat, and solo founder lessons.'}
Return ONLY valid JSON with keys: title, subtitle, summary, category, revenueLabel, monthlyRevenueUsd, buildTimeLabel, teamSize, techStack (string[]), keyTakeaways (string[]), growthChannels (string[]), markdownContent (700-1000 words, 5 ## headings), thinkingSummary.`;

  const { text } = await callEdgeGemini(apiKey, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: 'HIGH' },
      responseMimeType: 'application/json',
    },
  });
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const revLabel = String(parsed.revenueLabel || rawInput.revenueLabel || '$10K/mo');
  const revUsd =
    typeof parsed.monthlyRevenueUsd === 'number' && parsed.monthlyRevenueUsd > 0
      ? parsed.monthlyRevenueUsd
      : parseRevenueUsd(revLabel, 10000);
  const cat = String(parsed.category || rawInput.category || 'Productivity');
  return normalizeCaseStudyInput(
    {
      ...rawInput,
      title: parsed.title,
      subtitle: parsed.subtitle,
      summary: parsed.summary,
      category: CASE_CATEGORIES.includes(cat as (typeof CASE_CATEGORIES)[number]) ? cat : 'Productivity',
      revenueLabel: revLabel,
      monthlyRevenueUsd: revUsd,
      buildTimeLabel: parsed.buildTimeLabel || rawInput.buildTimeLabel,
      teamSize: parsed.teamSize || rawInput.teamSize,
      techStack: Array.isArray(parsed.techStack) ? parsed.techStack : rawInput.techStack,
      keyTakeaways: parsed.keyTakeaways,
      growthChannels: parsed.growthChannels,
      markdownContent: parsed.markdownContent,
      thinkingSummary: parsed.thinkingSummary,
      groundingSources: opts?.groundingSources ?? rawInput.groundingSources,
    },
    {
      sourceOrigin: opts?.sourceOrigin ?? 'api_upload',
      aiModel: 'gemini-4-hydrogen (Thinking HIGH)',
      batchId: opts?.batchId,
    },
  );
}

function getEdgeScannerStatus(): ScannerStatusResponse {
  return {
    intervalHours: SCAN_INTERVAL_HOURS,
    cronExpression: SCAN_CRON_EXPRESSION,
    utcSlots: FOUR_HOUR_UTC_SLOTS,
    autoScanEnabled: state.autoScanEnabled,
    isScanning: state.isScanning,
    lastScanAt: state.lastScanAt,
    nextScanAt: computeNextFourHourSlot(Date.now()),
    totalCompletedRuns: state.scanHistory.filter((r) => r.status !== 'failed').length,
    latestRun: state.scanHistory[0] ?? null,
    recentRuns: state.scanHistory.slice(0, 12),
    latestSignals: state.latestScanSignals.slice(0, 14),
  };
}

async function runEdgeSixMarketScan(
  trigger: ScanTriggerSource = 'scheduled',
): Promise<ScanRunRecord> {
  if (edgeScanPromise) return edgeScanPromise;
  state.isScanning = true;

  edgeScanPromise = (async () => {
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    const today = startedAt.slice(0, 10);
    const prevRankings = state.rankings.map((r) => ({ ...r }));
    const marketsScanned: CountryCode[] = [];
    let appsRefreshed = 0;

    const appMap = new Map(state.apps.map((a) => [a.id, a]));

    const results = await Promise.allSettled(
      ALLOWED_COUNTRIES.map(async (cParam) => {
        const res = await fetch(
          `https://rss.marketingtools.apple.com/api/v2/${cParam}/apps/top-paid/25/apps.json`,
        );
        if (!res.ok) throw new Error(`Apple RSS HTTP ${res.status}`);
        const json = (await res.json()) as {
          feed?: {
            results?: Array<{
              id: string;
              name: string;
              artistName: string;
              artworkUrl100?: string;
              url?: string;
              genres?: Array<{ name: string }>;
            }>;
          };
        };
        const nonGames = (json.feed?.results ?? [])
          .filter(
            (i) => !(i.genres ?? []).some((g) => g.name.toLowerCase() === 'games'),
          )
          .slice(0, 20);
        return { cParam, nonGames };
      }),
    );

    for (const outcome of results) {
      if (outcome.status !== 'fulfilled') continue;
      const { cParam, nonGames } = outcome.value;
      if (nonGames.length === 0) continue;

      const prevRanks = new Map(
        state.rankings
          .filter((r) => r.country === cParam && r.chartType === 'top_paid')
          .map((r) => [r.appId, r.rank]),
      );

      const newRankings: DailyRanking[] = [];
      nonGames.forEach((item, idx) => {
        const appId = `ios_${item.id}`;
        if (!appMap.has(appId)) {
          appMap.set(appId, {
            id: appId,
            platform: 'ios',
            storeId: item.id,
            bundleId: `com.app.${item.id}`,
            name: item.name,
            developer: item.artistName,
            iconUrl: item.artworkUrl100 || '',
            iconAccent: '#1D4ED8',
            screenshots: [],
            storeUrl: item.url || `https://apps.apple.com/${cParam}/app/id${item.id}`,
            primaryGenre: item.genres?.[0]?.name || 'Utilities',
            averageRating: 4.7,
            ratingCount: 1500,
            fileSizeBytes: 38_000_000,
            releaseDate: today,
            currentVersionReleaseDate: today,
            monetizationType: 'paid_upfront',
            soloBuildDifficulty: 4,
            backendDependency: 'local_only',
            estimatedMvpWeeks: 4,
            hasTeardown: true,
            teardownSlug: slugifyAppName(item.name, item.id, 'ios'),
          });
        } else {
          const existing = appMap.get(appId)!;
          if (item.artworkUrl100) existing.iconUrl = item.artworkUrl100;
        }
        const prev = prevRanks.get(appId);
        const existingRank = state.rankings.find(
          (r) => r.appId === appId && r.country === cParam,
        );
        newRankings.push({
          appId,
          country: cParam,
          chartType: 'top_paid',
          rank: idx + 1,
          rankDelta: typeof prev === 'number' ? prev - (idx + 1) : 999,
          price: existingRank?.price ?? 4.99,
          currency: COUNTRY_META[cParam].currency,
          formattedPrice:
            existingRank?.formattedPrice || `${COUNTRY_META[cParam].currency} 4.99`,
          snapshotDate: today,
        });
      });

      state.rankings = [
        ...state.rankings.filter(
          (r) => !(r.country === cParam && r.chartType === 'top_paid' && r.appId.startsWith('ios_')),
        ),
        ...newRankings,
      ];
      marketsScanned.push(cParam);
      appsRefreshed += newRankings.length;
    }

    state.apps = Array.from(appMap.values());
    const completedMs = Date.now();
    const completedAt = new Date(completedMs).toISOString();
    state.lastAppleSyncAt = completedAt;
    state.lastScanAt = completedAt;

    const signals = computeScanDeltaSignals(
      prevRankings,
      state.rankings,
      state.apps,
      completedAt,
      14,
    );
    if (signals.length > 0) state.latestScanSignals = signals;

    const newEntriesCount = signals.filter((s) => s.kind === 'new_entry').length;
    const rankMoversCount = signals.filter(
      (s) => s.kind === 'rank_surge' || s.kind === 'price_shift',
    ).length;

    const run: ScanRunRecord = {
      id: `scan_${Date.now().toString(36)}`,
      trigger,
      status:
        marketsScanned.length === ALLOWED_COUNTRIES.length
          ? 'completed'
          : marketsScanned.length > 0
            ? 'partial'
            : 'failed',
      startedAt,
      completedAt,
      durationMs: Math.max(1, completedMs - startedMs),
      marketsScanned,
      appsRefreshed,
      newEntriesCount,
      rankMoversCount,
      githubReposSynced: 0,
      summary:
        marketsScanned.length > 0
          ? `Edge 4h sweep scanned ${marketsScanned.length}/6 markets (${marketsScanned.map((c) => c.toUpperCase()).join('/')}) · ${appsRefreshed} paid charts refreshed.`
          : 'Edge sweep completed using cached storefront index.',
    };

    state.scanHistory.unshift(run);
    if (state.scanHistory.length > 24) state.scanHistory.length = 24;
    recordEdgeAudit('AUTO_MARKET_SCAN', `${marketsScanned.length} Markets`, run.summary, 'scheduler-4h');
    return run;
  })();

  try {
    return await edgeScanPromise;
  } finally {
    state.isScanning = false;
    edgeScanPromise = null;
  }
}

function recordEdgeAudit(action: string, target: string, detail: string, actor = 'admin') {
  state.auditLog.unshift({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    action,
    target: target.slice(0, 120),
    detail: detail.slice(0, 320),
    actor,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLog.length > 100) state.auditLog.length = 100;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signUserToken(user: AuthUser, secret: string): Promise<string> {
  const payload = btoa(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      handle: user.handle,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    }),
  );
  const sig = await sha256Hex(`${payload}.${secret}`);
  return `${payload}.${sig}`;
}

async function verifyUserToken(
  req: Request,
  secret: string,
): Promise<AuthUser | null> {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = await sha256Hex(`${payload}.${secret}`);
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(atob(payload)) as AuthUser & { exp?: number };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name,
      handle: parsed.handle,
    };
  } catch {
    return null;
  }
}

async function signAdminToken(secret: string): Promise<string> {
  const payload = btoa(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
  );
  const sig = await sha256Hex(`admin.${payload}.${secret}`);
  return `adm_${payload}.${sig}`;
}

async function verifyAdminToken(req: Request, secret: string): Promise<boolean> {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer adm_')) return false;
  const raw = header.slice('Bearer adm_'.length).trim();
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return false;
  const expected = await sha256Hex(`admin.${payload}.${secret}`);
  if (sig !== expected) return false;
  try {
    const parsed = JSON.parse(atob(payload)) as { role?: string; exp?: number };
    return parsed.role === 'admin' && Boolean(parsed.exp && parsed.exp > Date.now());
  } catch {
    return false;
  }
}

function getCatalogTotals(): { all: number; ios: number; android: number } {
  let ios = 0;
  let android = 0;
  for (const a of state.apps) {
    if (a.platform === 'android') android += 1;
    else ios += 1;
  }
  return { all: ios + android, ios, android };
}

function buildChartRows(
  country: CountryCode,
  chartType: ChartType,
  platform: PlatformFilter = 'all',
) {
  const publishedByApp = new Map<string, TeardownRecord>();
  for (const td of state.teardowns) {
    if (isPublishedTeardown(td)) {
      publishedByApp.set(td.appId, td);
    }
  }

  const appMap = new Map(
    state.apps.map((a) => {
      const pub = publishedByApp.get(a.id);
      return [
        a.id,
        {
          ...a,
          hasTeardown: true,
          teardownSlug:
            pub?.slug ||
            a.teardownSlug ||
            slugifyAppName(a.name, a.storeId, a.platform),
        },
      ];
    }),
  );
  const crossRegionMap = new Map<string, Partial<Record<CountryCode, number>>>();
  for (const r of state.rankings) {
    if (r.chartType !== chartType) continue;
    const entry = crossRegionMap.get(r.appId) ?? {};
    entry[r.country] = r.rank;
    crossRegionMap.set(r.appId, entry);
  }
  return state.rankings
    .filter((r) => r.country === country && r.chartType === chartType)
    .map((r) => {
      const app = appMap.get(r.appId);
      if (!app) return null;
      if (platform !== 'all' && app.platform !== platform) return null;
      const crossRegionRanks = crossRegionMap.get(r.appId) ?? {
        [country]: r.rank,
      };
      return {
        ...r,
        app,
        crossRegionRanks,
        arbitrageSignal: computeArbitrageSignal(crossRegionRanks),
      };
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.rank - b.rank || b.app.ratingCount - a.app.ratingCount);
}

function buildCrossCountryMatrix(
  chartType: ChartType,
  platform: PlatformFilter = 'all',
): CrossCountryMatrixRow[] {
  const publishedByApp = new Map<string, TeardownRecord>();
  for (const td of state.teardowns) {
    if (isPublishedTeardown(td)) {
      publishedByApp.set(td.appId, td);
    }
  }
  const appMap = new Map<string, AppRecord>(
    state.apps.map((a): [string, AppRecord] => {
      const pub = publishedByApp.get(a.id);
      return [
        a.id,
        {
          ...a,
          hasTeardown: true,
          teardownSlug:
            pub?.slug ||
            a.teardownSlug ||
            slugifyAppName(a.name, a.storeId, a.platform),
        },
      ];
    }),
  );

  const grouped = new Map<
    string,
    {
      ranks: Partial<Record<CountryCode, number>>;
      prices: Partial<Record<CountryCode, string>>;
      usdHint: number;
      bestRank: number;
      bestCountry: CountryCode;
    }
  >();

  for (const r of state.rankings) {
    if (r.chartType !== chartType) continue;
    const entry = grouped.get(r.appId) ?? {
      ranks: {},
      prices: {},
      usdHint: 0,
      bestRank: 999,
      bestCountry: r.country,
    };
    entry.ranks[r.country] = r.rank;
    entry.prices[r.country] = r.formattedPrice;
    if (r.country === 'us' && r.price > 0) {
      entry.usdHint = r.price;
    } else if (entry.usdHint === 0 && r.price > 0) {
      entry.usdHint = r.currency === 'JPY' ? Number((r.price / 152).toFixed(2)) : r.price;
    }
    if (r.rank < entry.bestRank) {
      entry.bestRank = r.rank;
      entry.bestCountry = r.country;
    }
    grouped.set(r.appId, entry);
  }

  const rows: CrossCountryMatrixRow[] = [];
  for (const [appId, data] of grouped.entries()) {
    const app = appMap.get(appId);
    if (!app) continue;
    if (platform !== 'all' && app.platform !== platform) continue;
    rows.push({
      app,
      ranksByCountry: data.ranks,
      pricesByCountry: data.prices,
      numericPriceUsdHint: data.usdHint || 4.99,
      coveredMarketsCount: Object.keys(data.ranks).length,
      bestRank: data.bestRank,
      bestCountry: data.bestCountry,
      arbitrageSignal: computeArbitrageSignal(data.ranks),
    });
  }

  rows.sort(
    (a, b) =>
      a.bestRank - b.bestRank ||
      a.coveredMarketsCount - b.coveredMarketsCount ||
      b.app.ratingCount - a.app.ratingCount,
  );
  return rows;
}

function ensureEdgeTeardown(teardownId: string): TeardownRecord | null {
  const existing = state.teardowns.find((t) => t.id === teardownId);
  if (existing) return existing;
  if (teardownId.startsWith('td_')) {
    const appId = teardownId.slice(3);
    const app = state.apps.find((a) => a.id === appId);
    if (app) {
      const rankings = state.rankings.filter((r) => r.appId === app.id);
      const synth = synthesizeDetailedTeardown(app, rankings);
      state.teardowns.push(synth);
      return synth;
    }
  }
  return null;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const secret = env.AUTH_SECRET || 'paidapphunt-edge-ephemeral-signing-key';

  // 1. GET /api/charts
  if (method === 'GET' && path === '/api/charts') {
    const cParam = (url.searchParams.get('country') || 'us').toLowerCase();
    const tParam = (url.searchParams.get('chartType') || 'top_paid').toLowerCase();
    const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
    const country: CountryCode = isCountryCode(cParam) ? cParam : 'us';
    const chartType: ChartType = isChartType(tParam) ? tParam : 'top_paid';
    const platform: PlatformFilter =
      pParam === 'ios' || pParam === 'android' ? pParam : 'all';
    const catalogTotals = getCatalogTotals();
    return jsonResponse({
      country,
      chartType,
      platform,
      rows: buildChartRows(country, chartType, platform),
      lastSyncedAt: state.lastAppleSyncAt,
      totalTeardowns: catalogTotals.all,
      catalogTotals,
    });
  }

  // 1B. GET /api/charts/matrix
  if (method === 'GET' && path === '/api/charts/matrix') {
    const tParam = (url.searchParams.get('chartType') || 'top_paid').toLowerCase();
    const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
    const chartType: ChartType = isChartType(tParam) ? tParam : 'top_paid';
    const platform: PlatformFilter =
      pParam === 'ios' || pParam === 'android' ? pParam : 'all';
    const catalogTotals = getCatalogTotals();
    return jsonResponse({
      chartType,
      platform,
      rows: buildCrossCountryMatrix(chartType, platform),
      lastSyncedAt: state.lastAppleSyncAt,
      totalTeardowns: catalogTotals.all,
      catalogTotals,
    });
  }

  // 2. POST /api/charts/sync (live Apple RSS fetch from Cloudflare Edge)
  if (method === 'POST' && path === '/api/charts/sync') {
    const body = (await request.json().catch(() => ({}))) as {
      country?: string;
      chartType?: string;
    };
    const cParam = String(body.country || 'us').toLowerCase();
    const tParam = String(body.chartType || 'top_paid').toLowerCase();
    if (!isCountryCode(cParam) || !isChartType(tParam)) {
      return jsonResponse({ error: 'Invalid country or chartType.' }, 400);
    }

    try {
      const today = new Date().toISOString().slice(0, 10);
      if (tParam === 'top_paid') {
        const res = await fetch(
          `https://rss.marketingtools.apple.com/api/v2/${cParam}/apps/top-paid/25/apps.json`,
        );
        if (!res.ok) throw new Error(`Apple RSS HTTP ${res.status}`);
        const json = (await res.json()) as {
          feed?: {
            results?: Array<{
              id: string;
              name: string;
              artistName: string;
              artworkUrl100?: string;
              url?: string;
              genres?: Array<{ name: string }>;
            }>;
          };
        };
        const nonGames = (json.feed?.results ?? [])
          .filter(
            (i) => !(i.genres ?? []).some((g) => g.name.toLowerCase() === 'games'),
          )
          .slice(0, 20);

        const prevRanks = new Map(
          state.rankings
            .filter((r) => r.country === cParam && r.chartType === tParam)
            .map((r) => [r.appId, r.rank]),
        );

        const appMap = new Map(state.apps.map((a) => [a.id, a]));
        const newRankings: DailyRanking[] = [];
        nonGames.forEach((item, idx) => {
          const appId = `ios_${item.id}`;
          if (!appMap.has(appId)) {
            appMap.set(appId, {
              id: appId,
              platform: 'ios',
              storeId: item.id,
              bundleId: `com.app.${item.id}`,
              name: item.name,
              developer: item.artistName,
              iconUrl: item.artworkUrl100 || '',
              iconAccent: '#1D4ED8',
              screenshots: [],
              storeUrl:
                item.url || `https://apps.apple.com/${cParam}/app/id${item.id}`,
              primaryGenre: item.genres?.[0]?.name || 'Utilities',
              averageRating: 4.7,
              ratingCount: 1500,
              fileSizeBytes: 38_000_000,
              releaseDate: today,
              currentVersionReleaseDate: today,
              monetizationType: 'paid_upfront',
              soloBuildDifficulty: 4,
              backendDependency: 'local_only',
              estimatedMvpWeeks: 4,
              hasTeardown: false,
            });
          } else {
            const existing = appMap.get(appId)!;
            if (item.artworkUrl100) existing.iconUrl = item.artworkUrl100;
          }
          const prev = prevRanks.get(appId);
          newRankings.push({
            appId,
            country: cParam,
            chartType: tParam,
            rank: idx + 1,
            rankDelta: typeof prev === 'number' ? prev - (idx + 1) : 999,
            price: 4.99,
            currency: COUNTRY_META[cParam].currency,
            formattedPrice:
              state.rankings.find((r) => r.appId === appId && r.country === cParam)
                ?.formattedPrice || `${COUNTRY_META[cParam].currency} 4.99`,
            snapshotDate: today,
          });
        });

        state.apps = Array.from(appMap.values());
        state.rankings = [
          ...state.rankings.filter(
            (r) => !(r.country === cParam && r.chartType === tParam),
          ),
          ...newRankings,
        ];
        state.lastAppleSyncAt = new Date().toISOString();
      }
      return jsonResponse({
        syncedCount: buildChartRows(cParam, tParam).length,
        country: cParam,
        chartType: tParam,
        rows: buildChartRows(cParam, tParam),
        lastSyncedAt: state.lastAppleSyncAt,
        totalTeardowns: state.teardowns.filter(isPublishedTeardown).length,
      });
    } catch (err) {
      return jsonResponse(
        {
          error:
            err instanceof Error ? err.message : 'Apple RSS sync unavailable.',
        },
        502,
      );
    }
  }

  // 3. GET /api/teardowns (Paginated across 1,000 iOS + Android apps)
  if (method === 'GET' && path === '/api/teardowns') {
    const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
    const platform: PlatformFilter =
      pParam === 'ios' || pParam === 'android' ? pParam : 'all';
    const genre = (url.searchParams.get('genre') || 'all').trim();
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const onlyEasy = url.searchParams.get('onlyEasy') === 'true';
    const savedRaw = (url.searchParams.get('savedIds') || '').trim();
    const savedSet = savedRaw ? new Set(savedRaw.split(',').filter(Boolean)) : null;
    const pageReq = Number(url.searchParams.get('page') || 1) || 1;
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 24) || 24));

    const customByApp = new Map<string, TeardownRecord>();
    for (const td of state.teardowns) {
      if (isPublishedTeardown(td)) customByApp.set(td.appId, td);
    }

    const primaryRankingByApp = new Map<string, DailyRanking>();
    for (const r of state.rankings) {
      const prev = primaryRankingByApp.get(r.appId);
      if (!prev || r.country === 'us') primaryRankingByApp.set(r.appId, r);
    }

    const genreSet = new Set<string>();
    const allItems = state.apps.map((app) => {
      genreSet.add(app.primaryGenre);
      const custom = customByApp.get(app.id);
      const rank = primaryRankingByApp.get(app.id);
      if (custom) {
        const enriched = enrichEditorialTeardown(app, custom, rank ? [rank] : []);
        return {
          id: enriched.id,
          appId: enriched.appId,
          slug: enriched.slug,
          status: enriched.status,
          title: enriched.title,
          tldrSummary: enriched.tldrSummary,
          payReasonTags: enriched.payReasonTags,
          screenshots: enriched.screenshots?.length ? enriched.screenshots : app.screenshots,
          readMinutes: estimateReadMinutes(enriched.markdownContent),
          viewCount: enriched.viewCount,
          voteWorthBuilding: enriched.voteWorthBuilding,
          voteTooCrowded: enriched.voteTooCrowded,
          voteBuildingNow: enriched.voteBuildingNow,
          publishedAt: enriched.publishedAt,
          isEditorialPick: true,
          app: { ...app, hasTeardown: true, teardownSlug: enriched.slug },
        };
      }
      const synth = synthesizeDetailedTeardown(app, rank ? [rank] : []);
      return {
        id: synth.id,
        appId: synth.appId,
        slug: synth.slug,
        status: synth.status,
        title: synth.title,
        tldrSummary: synth.tldrSummary,
        payReasonTags: synth.payReasonTags,
        screenshots: app.screenshots,
        readMinutes: estimateReadMinutes(synth.markdownContent),
        viewCount: synth.viewCount,
        voteWorthBuilding: synth.voteWorthBuilding,
        voteTooCrowded: synth.voteTooCrowded,
        voteBuildingNow: synth.voteBuildingNow,
        publishedAt: synth.publishedAt,
        isEditorialPick: false,
        app: { ...app, hasTeardown: true, teardownSlug: synth.slug },
      };
    });

    const filtered = allItems.filter((item) => {
      if (platform !== 'all' && item.app.platform !== platform) return false;
      if (genre && genre !== 'all' && item.app.primaryGenre !== genre) return false;
      if (onlyEasy && item.app.soloBuildDifficulty > 4) return false;
      if (savedSet && !savedSet.has(item.app.id)) return false;
      if (q) {
        const hay = [
          item.title,
          item.tldrSummary,
          item.app.name,
          item.app.developer,
          item.app.primaryGenre,
          item.app.storeId,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort(
      (a, b) =>
        Number(b.isEditorialPick) - Number(a.isEditorialPick) ||
        b.voteWorthBuilding - a.voteWorthBuilding ||
        b.app.ratingCount - a.app.ratingCount,
    );

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(totalPages, Math.max(1, pageReq));
    const start = (page - 1) * limit;

    return jsonResponse({
      teardowns: filtered.slice(start, start + limit),
      total,
      page,
      totalPages,
      platformCounts: getCatalogTotals(),
      genres: Array.from(genreSet).sort((a, b) => a.localeCompare(b)),
    });
  }

  // 4. POST /api/teardowns/generate (Live Gemini REST on Cloudflare Edge)
  if (method === 'POST' && path === '/api/teardowns/generate') {
    const body = (await request.json().catch(() => ({}))) as {
      storeId?: string;
      country?: string;
    };
    const storeId = String(body.storeId || '').trim();
    const cParam = String(body.country || 'us').toLowerCase();
    const country: CountryCode = isCountryCode(cParam) ? cParam : 'us';

    if (!/^\d{5,15}$/.test(storeId)) {
      return jsonResponse(
        { error: 'Please enter a valid numeric iOS App Store ID (5–15 digits).' },
        400,
      );
    }
    if (!env.GEMINI_API_KEY) {
      return jsonResponse(
        {
          error:
            'GEMINI_API_KEY secret is not configured in Cloudflare Pages environment variables yet.',
        },
        503,
      );
    }

    try {
      const lookupRes = await fetch(
        `https://itunes.apple.com/lookup?id=${storeId}&country=${country}`,
      );
      const lookupJson = (await lookupRes.json()) as {
        results?: Array<Record<string, unknown>>;
      };
      const item = lookupJson.results?.[0];
      if (!item) {
        return jsonResponse(
          { error: `No iOS app found for ID ${storeId}.` },
          404,
        );
      }
      const appName = String(item.trackName || `App ${storeId}`);
      const slug = slugifyAppName(appName, storeId);

      const prompt = `Write a concise 5-section reverse-engineering teardown of iOS app "${appName}" by "${item.artistName}" (${item.formattedPrice}, genre ${item.primaryGenreName}). Put "${AUTH_WALL_MARKER}" between Section 3 and Section 4.`;
      const gemRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
          }),
        },
      );
      if (!gemRes.ok) {
        throw new Error(`Gemini API returned HTTP ${gemRes.status}`);
      }
      const gemJson = (await gemRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const md =
        gemJson.candidates?.[0]?.content?.parts?.[0]?.text ||
        `## 1. Overview\n${appName}\n\n${AUTH_WALL_MARKER}\n\n## 4. Hijack Playbook\nFocus on lightweight offline UX.`;

      const appId = `ios_${storeId}`;
      const shotUrls = Array.isArray(item.screenshotUrls)
        ? (item.screenshotUrls as unknown[])
            .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u))
            .slice(0, 6)
        : [];
      const newApp: AppRecord = {
        id: appId,
        platform: 'ios',
        storeId,
        bundleId: String(item.bundleId || `com.app.${storeId}`),
        name: appName,
        developer: String(item.artistName || 'Developer'),
        iconUrl: String(item.artworkUrl512 || item.artworkUrl100 || ''),
        iconAccent: '#1D4ED8',
        screenshots: shotUrls,
        storeUrl: String(
          item.trackViewUrl || `https://apps.apple.com/${country}/app/id${storeId}`,
        ),
        primaryGenre: String(item.primaryGenreName || 'Utilities'),
        averageRating: Number(item.averageUserRating || 4.6),
        ratingCount: Number(item.userRatingCount || 500),
        fileSizeBytes: Number(item.fileSizeBytes || 40_000_000),
        releaseDate: String(item.releaseDate || '').slice(0, 10),
        currentVersionReleaseDate: String(item.currentVersionReleaseDate || '').slice(
          0,
          10,
        ),
        monetizationType: Number(item.price || 0) > 0 ? 'paid_upfront' : 'freemium_iap',
        soloBuildDifficulty: 4,
        backendDependency: 'local_only',
        estimatedMvpWeeks: 4,
        hasTeardown: true,
        teardownSlug: slug,
      };
      const newTd: TeardownRecord = {
        id: `td_${storeId}`,
        appId,
        slug,
        status: 'published',
        title: `${appName}: Reverse-Engineering Monetization & Indie Hijack Playbook`,
        tldrSummary: `Live teardown generated for ${appName} (${item.formattedPrice || 'iOS'}).`,
        targetPersona: `iOS ${newApp.primaryGenre} users seeking focused native software.`,
        moatType: 'Category brand familiarity and App Store review depth.',
        payReasonTags: ['Native iOS UX', newApp.primaryGenre],
        screenshots: shotUrls,
        painPoints: [
          {
            issue: 'Feature bloat and pricing friction in recent updates',
            userQuoteSummary: 'Users report wanting a lighter, faster alternative.',
            indieHijackAngle: 'Ship a single-purpose SwiftUI MVP with transparent one-time pricing.',
          },
        ],
        techStack: {
          framework: 'SwiftUI',
          localStorage: 'SwiftData / GRDB.swift',
          keySystemApis: ['WidgetKit', 'AppIntents'],
          matchedGithubRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios'],
        },
        markdownContent: md,
        aiModel: 'gemini-4-hydrogen',
        aiGeneratedAt: new Date().toISOString(),
        viewCount: 1,
        voteWorthBuilding: 1,
        voteTooCrowded: 0,
        voteBuildingNow: 0,
        publishedAt: new Date().toISOString().slice(0, 10),
      };

      state.apps = [newApp, ...state.apps.filter((a) => a.id !== appId)];
      state.teardowns = [newTd, ...state.teardowns.filter((t) => t.slug !== slug)];
      return jsonResponse({ slug, title: newTd.title, app: newApp }, 201);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Teardown generation failed.' },
        500,
      );
    }
  }

  // 4B. Admin Studio Routes (/api/admin/*)
  if (method === 'GET' && path === '/api/admin/status') {
    const envPass = env.ADMIN_PASSCODE?.trim();
    const configured = Boolean((envPass && envPass.length >= 6) || state.adminPassHash);
    const authenticated = await verifyAdminToken(request, secret);
    return jsonResponse({
      configured,
      requiresSetup: !configured,
      authenticated,
    });
  }

  if (method === 'POST' && path === '/api/admin/bootstrap') {
    const envPass = env.ADMIN_PASSCODE?.trim();
    if ((envPass && envPass.length >= 6) || state.adminPassHash) {
      return jsonResponse(
        { error: 'Admin passcode is already configured. Please sign in.' },
        400,
      );
    }
    const body = (await request.json().catch(() => ({}))) as { passcode?: string };
    const passcode = String(body.passcode || '').trim();
    if (passcode.length < 6 || passcode.length > 128) {
      return jsonResponse(
        { error: 'Admin passcode must be between 6 and 128 characters.' },
        400,
      );
    }
    const salt = crypto.randomUUID();
    state.adminPassSalt = salt;
    state.adminPassHash = await sha256Hex(`${salt}:${passcode}`);
    const token = await signAdminToken(secret);
    return jsonResponse({ token }, 201);
  }

  if (method === 'POST' && path === '/api/admin/login') {
    const body = (await request.json().catch(() => ({}))) as { passcode?: string };
    const passcode = String(body.passcode || '').trim();
    const envPass = env.ADMIN_PASSCODE?.trim();
    if (envPass && envPass.length >= 6) {
      if (passcode !== envPass) {
        return jsonResponse({ error: 'Invalid admin passcode.' }, 401);
      }
      return jsonResponse({ token: await signAdminToken(secret) });
    }
    if (!state.adminPassHash || !state.adminPassSalt) {
      return jsonResponse({ error: 'Admin passcode is not set up yet.' }, 401);
    }
    const hash = await sha256Hex(`${state.adminPassSalt}:${passcode}`);
    if (hash !== state.adminPassHash) {
      return jsonResponse({ error: 'Invalid admin passcode.' }, 401);
    }
    return jsonResponse({ token: await signAdminToken(secret) });
  }

  if (method === 'POST' && path === '/api/admin/logout') {
    return jsonResponse({ ok: true });
  }

  if (path.startsWith('/api/admin/')) {
    const isAdmin = await verifyAdminToken(request, secret);
    if (!isAdmin) {
      return jsonResponse({ error: 'Admin authentication required.' }, 401);
    }

    if (method === 'GET' && path === '/api/admin/teardowns') {
      const appMap = new Map(state.apps.map((a) => [a.id, a]));
      const teardowns = state.teardowns
        .map((td) => {
          const app = appMap.get(td.appId);
          if (!app) return null;
          return {
            ...td,
            screenshots: td.screenshots?.length ? td.screenshots : app.screenshots,
            app,
          };
        })
        .filter((x) => x !== null)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
          return (b.aiGeneratedAt ?? b.publishedAt).localeCompare(
            a.aiGeneratedAt ?? a.publishedAt,
          );
        });
      return jsonResponse({ teardowns, catalogApps: state.apps });
    }

    if (method === 'POST' && path === '/api/admin/analyze') {
      const body = (await request.json().catch(() => ({}))) as {
        storeId?: string;
        country?: string;
      };
      const storeId = String(body.storeId || '').trim();
      const cParam = String(body.country || 'us').toLowerCase();
      const country: CountryCode = isCountryCode(cParam) ? cParam : 'us';
      if (!/^\d{5,15}$/.test(storeId)) {
        return jsonResponse(
          { error: 'Please enter a valid numeric iOS App Store ID (5–15 digits).' },
          400,
        );
      }
      if (!env.GEMINI_API_KEY) {
        return jsonResponse(
          {
            error:
              'GEMINI_API_KEY secret is not configured in Cloudflare Pages environment variables yet.',
          },
          503,
        );
      }

      try {
        const lookupRes = await fetch(
          `https://itunes.apple.com/lookup?id=${storeId}&country=${country}`,
        );
        const lookupJson = (await lookupRes.json()) as {
          results?: Array<Record<string, unknown>>;
        };
        const item = lookupJson.results?.[0];
        if (!item) {
          return jsonResponse({ error: `No iOS app found for ID ${storeId}.` }, 404);
        }
        const appName = String(item.trackName || `App ${storeId}`);
        const slug = slugifyAppName(appName, storeId);
        const shotUrls = Array.isArray(item.screenshotUrls)
          ? (item.screenshotUrls as unknown[])
              .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u))
              .slice(0, 6)
          : [];

        const prompt = `Write a detailed, zero-fluff 5-section reverse-engineering teardown of iOS app "${appName}" by "${item.artistName}" (${item.formattedPrice}, genre ${item.primaryGenreName}) for indie developers. Put the exact line "${AUTH_WALL_MARKER}" between Section 3 and Section 4. Include a SQLite schema block in Section 5.`;
        const gemRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
            }),
          },
        );
        if (!gemRes.ok) {
          throw new Error(`Gemini API returned HTTP ${gemRes.status}`);
        }
        const gemJson = (await gemRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const md =
          gemJson.candidates?.[0]?.content?.parts?.[0]?.text ||
          `## 1. Overview\n${appName}\n\n${AUTH_WALL_MARKER}\n\n## 4. Hijack Playbook\nFocus on lightweight offline UX.`;

        const appId = `ios_${storeId}`;
        const newApp: AppRecord = {
          id: appId,
          platform: 'ios',
          storeId,
          bundleId: String(item.bundleId || `com.app.${storeId}`),
          name: appName,
          developer: String(item.artistName || 'Developer'),
          iconUrl: String(item.artworkUrl512 || item.artworkUrl100 || ''),
          iconAccent: '#1D4ED8',
          screenshots: shotUrls,
          storeUrl: String(
            item.trackViewUrl || `https://apps.apple.com/${country}/app/id${storeId}`,
          ),
          primaryGenre: String(item.primaryGenreName || 'Utilities'),
          averageRating: Number(item.averageUserRating || 4.6),
          ratingCount: Number(item.userRatingCount || 500),
          fileSizeBytes: Number(item.fileSizeBytes || 40_000_000),
          releaseDate: String(item.releaseDate || '').slice(0, 10),
          currentVersionReleaseDate: String(item.currentVersionReleaseDate || '').slice(
            0,
            10,
          ),
          monetizationType: Number(item.price || 0) > 0 ? 'paid_upfront' : 'freemium_iap',
          soloBuildDifficulty: 4,
          backendDependency: 'local_only',
          estimatedMvpWeeks: 4,
          hasTeardown: false,
        };
        const nowIso = new Date().toISOString();
        const newTd: TeardownRecord = {
          id: `td_${storeId}`,
          appId,
          slug,
          status: 'draft',
          title: `${appName}: Reverse-Engineering Its ${item.formattedPrice || 'iOS'} Monetization & Indie Hijack Playbook`,
          tldrSummary: `AI draft teardown generated for ${appName} (${item.formattedPrice || 'iOS'}) awaiting editorial review.`,
          targetPersona: `iOS ${newApp.primaryGenre} users seeking focused native software.`,
          moatType: 'Category brand familiarity and App Store review depth.',
          payReasonTags: ['Native iOS UX', newApp.primaryGenre],
          screenshots: shotUrls,
          painPoints: [
            {
              issue: 'Feature bloat and pricing friction in recent updates',
              userQuoteSummary: 'Users report wanting a lighter, faster alternative.',
              indieHijackAngle:
                'Ship a single-purpose SwiftUI MVP with transparent one-time pricing.',
            },
          ],
          techStack: {
            framework: 'SwiftUI',
            localStorage: 'SwiftData / GRDB.swift',
            keySystemApis: ['WidgetKit', 'AppIntents'],
            matchedGithubRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios'],
          },
          markdownContent: md,
          aiModel: 'gemini-4-hydrogen',
          aiGeneratedAt: nowIso,
          viewCount: 0,
          voteWorthBuilding: 0,
          voteTooCrowded: 0,
          voteBuildingNow: 0,
          publishedAt: nowIso.slice(0, 10),
        };

        state.apps = [newApp, ...state.apps.filter((a) => a.id !== appId)];
        state.teardowns = [newTd, ...state.teardowns.filter((t) => t.appId !== appId)];
        return jsonResponse({ teardown: { ...newTd, app: newApp } }, 201);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'AI analysis failed.' },
          500,
        );
      }
    }

    const refreshMatch = path.match(/^\/api\/admin\/teardowns\/([^/]+)\/refresh-screenshots$/);
    if (method === 'POST' && refreshMatch) {
      const id = decodeURIComponent(refreshMatch[1]);
      const td = state.teardowns.find((t) => t.id === id);
      if (!td) return jsonResponse({ error: 'Teardown not found.' }, 404);
      const app = state.apps.find((a) => a.id === td.appId);
      if (!app) return jsonResponse({ error: 'App not found.' }, 404);
      const body = (await request.json().catch(() => ({}))) as { country?: string };
      const country = isCountryCode(String(body.country || 'us').toLowerCase())
        ? (String(body.country).toLowerCase() as CountryCode)
        : 'us';
      try {
        const res = await fetch(
          `https://itunes.apple.com/lookup?id=${app.storeId}&country=${country}`,
        );
        const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
        const item = json.results?.[0];
        const shots = Array.isArray(item?.screenshotUrls)
          ? (item.screenshotUrls as unknown[])
              .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u))
              .slice(0, 6)
          : [];
        if (shots.length) {
          td.screenshots = shots;
          app.screenshots = shots;
        }
        const icon = String(item?.artworkUrl512 || item?.artworkUrl100 || '');
        if (icon && isSafeHttpUrl(icon)) app.iconUrl = icon;
        return jsonResponse({ teardown: { ...td, app }, fetchedCount: shots.length });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Screenshot fetch failed.' },
          502,
        );
      }
    }

    const adminItemMatch = path.match(/^\/api\/admin\/teardowns\/([^/]+)$/);
    if (method === 'PATCH' && adminItemMatch) {
      const id = decodeURIComponent(adminItemMatch[1]);
      const td = state.teardowns.find((t) => t.id === id);
      if (!td) return jsonResponse({ error: 'Teardown not found.' }, 404);
      const app = state.apps.find((a) => a.id === td.appId);
      if (!app) return jsonResponse({ error: 'App not found.' }, 404);

      const patch = (await request.json().catch(() => ({}))) as {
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
      };
      if (patch.status === 'draft' || patch.status === 'published') {
        td.status = patch.status;
        if (patch.status === 'published') {
          td.publishedAt = new Date().toISOString().slice(0, 10);
        }
      }
      if (typeof patch.title === 'string' && patch.title.trim()) {
        td.title = patch.title.trim().slice(0, 240);
      }
      if (typeof patch.tldrSummary === 'string' && patch.tldrSummary.trim()) {
        td.tldrSummary = patch.tldrSummary.trim().slice(0, 800);
      }
      if (typeof patch.targetPersona === 'string') {
        td.targetPersona = patch.targetPersona.trim().slice(0, 600);
      }
      if (typeof patch.moatType === 'string') {
        td.moatType = patch.moatType.trim().slice(0, 600);
      }
      if (Array.isArray(patch.payReasonTags)) {
        td.payReasonTags = patch.payReasonTags
          .map((t) => String(t).trim())
          .filter(Boolean)
          .slice(0, 6);
      }
      if (Array.isArray(patch.screenshots)) {
        const clean = patch.screenshots
          .map((u) => String(u).trim())
          .filter(isSafeHttpUrl)
          .slice(0, 8);
        td.screenshots = clean;
        app.screenshots = clean;
      }
      if (typeof patch.markdownContent === 'string' && patch.markdownContent.trim().length >= 20) {
        td.markdownContent = patch.markdownContent.trim().slice(0, 40_000);
      }
      if (typeof patch.soloBuildDifficulty === 'number') {
        app.soloBuildDifficulty = Math.min(10, Math.max(1, Math.round(patch.soloBuildDifficulty)));
      }
      if (typeof patch.estimatedMvpWeeks === 'number') {
        app.estimatedMvpWeeks = Math.min(52, Math.max(1, Math.round(patch.estimatedMvpWeeks)));
      }
      if (
        patch.backendDependency === 'local_only' ||
        patch.backendDependency === 'light_cloud' ||
        patch.backendDependency === 'heavy_backend'
      ) {
        app.backendDependency = patch.backendDependency;
      }
      app.hasTeardown = td.status === 'published';
      app.teardownSlug = td.status === 'published' ? td.slug : undefined;
      return jsonResponse({ teardown: { ...td, app } });
    }

    if (method === 'DELETE' && adminItemMatch) {
      const id = decodeURIComponent(adminItemMatch[1]);
      const idx = state.teardowns.findIndex((t) => t.id === id);
      if (idx < 0) return jsonResponse({ error: 'Teardown not found.' }, 404);
      state.teardowns.splice(idx, 1);
      recordEdgeAudit('EDITORIAL_DELETE', id, 'Deleted custom editorial teardown');
      return jsonResponse({ ok: true });
    }

    if (method === 'PATCH' && path === '/api/admin/scanner') {
      const body = (await request.json().catch(() => ({}))) as {
        autoScanEnabled?: boolean;
      };
      if (typeof body.autoScanEnabled === 'boolean') {
        state.autoScanEnabled = body.autoScanEnabled;
        recordEdgeAudit(
          'SCANNER_CONFIG',
          '4h Market Scanner',
          `Auto-scan set to ${body.autoScanEnabled ? 'ENABLED' : 'PAUSED'}`,
        );
      }
      return jsonResponse(getEdgeScannerStatus());
    }

    if (method === 'PATCH' && path === '/api/admin/cases/pipeline') {
      const body = (await request.json().catch(() => ({}))) as { autoBatchEnabled?: boolean };
      if (typeof body.autoBatchEnabled === 'boolean') {
        state.autoCaseBatchEnabled = body.autoBatchEnabled;
      }
      return jsonResponse(getEdgeCasePipelineStatus());
    }

    const adminCaseDeleteMatch = path.match(/^\/api\/admin\/cases\/([^/]+)$/);
    if (method === 'DELETE' && adminCaseDeleteMatch) {
      const id = decodeURIComponent(adminCaseDeleteMatch[1]);
      const idx = state.caseStudies.findIndex((c) => c.id === id);
      if (idx < 0) return jsonResponse({ error: 'Case study not found.' }, 404);
      state.caseStudies.splice(idx, 1);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && path === '/api/admin/overview') {
      const iosApps = state.apps.filter((a) => a.platform === 'ios').length;
      const androidApps = state.apps.filter((a) => a.platform === 'android').length;
      const published = state.teardowns.filter((t) => t.status === 'published').length;
      const drafts = state.teardowns.filter((t) => t.status === 'draft').length;
      const totalVotes = state.teardowns.reduce(
        (s, t) => s + t.voteWorthBuilding + t.voteTooCrowded + t.voteBuildingNow,
        0,
      );
      const totalViews = state.teardowns.reduce((s, t) => s + t.viewCount, 0);
      const localCount = state.apps.filter((a) => a.backendDependency === 'local_only').length;
      const easySoloCount = state.apps.filter((a) => a.soloBuildDifficulty <= 4).length;
      const stats: AdminOverviewStats = {
        totalApps: state.apps.length,
        iosApps,
        androidApps,
        editorialPublished: published,
        editorialDrafts: drafts,
        totalUsers: state.users.size,
        totalComments: state.comments.length,
        totalSubscribers: 412 + state.subscriptions.size,
        totalVotes,
        totalViews,
        lastAppleSyncAt: state.lastAppleSyncAt,
        lastGithubSyncAt: state.lastGithubSyncAt,
        localOnlyPct: state.apps.length ? Math.round((localCount / state.apps.length) * 100) : 0,
        easySoloCount,
      };
      return jsonResponse({
        stats,
        auditLog: state.auditLog.slice(0, 30),
        settings: { ...state.settings },
      });
    }

    if (method === 'GET' && path === '/api/admin/catalog') {
      const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
      const platform: PlatformFilter =
        pParam === 'ios' || pParam === 'android' ? pParam : 'all';
      const genre = (url.searchParams.get('genre') || 'all').trim();
      const bParam = url.searchParams.get('backend') || 'all';
      const backend =
        bParam === 'local_only' || bParam === 'light_cloud' || bParam === 'heavy_backend'
          ? bParam
          : 'all';
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const pageNum = Number(url.searchParams.get('page') || 1) || 1;
      const limitNum = Math.min(100, Math.max(10, Number(url.searchParams.get('limit') || 25) || 25));

      const primaryRank = new Map<string, DailyRanking>();
      for (const r of state.rankings) {
        const prev = primaryRank.get(r.appId);
        if (!prev || r.country === 'us') primaryRank.set(r.appId, r);
      }
      const genres = Array.from(new Set(state.apps.map((a) => a.primaryGenre))).sort((a, b) =>
        a.localeCompare(b),
      );
      const filtered = state.apps
        .filter((a) => {
          if (platform !== 'all' && a.platform !== platform) return false;
          if (genre !== 'all' && a.primaryGenre !== genre) return false;
          if (backend !== 'all' && a.backendDependency !== backend) return false;
          if (q) {
            const hay = `${a.name} ${a.developer} ${a.primaryGenre} ${a.storeId}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => b.ratingCount - a.ratingCount);

      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / limitNum));
      const page = Math.min(totalPages, Math.max(1, pageNum));
      const start = (page - 1) * limitNum;

      return jsonResponse({
        apps: filtered.slice(start, start + limitNum).map((a) => {
          const rank = primaryRank.get(a.id);
          return {
            ...a,
            primaryPriceUsd: rank?.price ?? 4.99,
            formattedPrice: rank?.formattedPrice ?? '$4.99',
          };
        }),
        total,
        page,
        totalPages,
        genres,
      });
    }

    const adminAppMatch = path.match(/^\/api\/admin\/apps\/([^/]+)$/);
    if (method === 'PATCH' && adminAppMatch) {
      const appId = decodeURIComponent(adminAppMatch[1]);
      const app = state.apps.find((a) => a.id === appId);
      if (!app) return jsonResponse({ error: 'App not found.' }, 404);
      const patch = (await request.json().catch(() => ({}))) as {
        soloBuildDifficulty?: number;
        estimatedMvpWeeks?: number;
        backendDependency?: BackendDependency;
        monetizationType?: MonetizationType;
        primaryGenre?: string;
        descriptionSnippet?: string;
        priceUsd?: number;
      };
      if (typeof patch.soloBuildDifficulty === 'number' && Number.isFinite(patch.soloBuildDifficulty)) {
        app.soloBuildDifficulty = Math.min(10, Math.max(1, Math.round(patch.soloBuildDifficulty)));
      }
      if (typeof patch.estimatedMvpWeeks === 'number' && Number.isFinite(patch.estimatedMvpWeeks)) {
        app.estimatedMvpWeeks = Math.min(52, Math.max(1, Math.round(patch.estimatedMvpWeeks)));
      }
      if (
        patch.backendDependency === 'local_only' ||
        patch.backendDependency === 'light_cloud' ||
        patch.backendDependency === 'heavy_backend'
      ) {
        app.backendDependency = patch.backendDependency;
      }
      if (
        patch.monetizationType === 'paid_upfront' ||
        patch.monetizationType === 'subscription' ||
        patch.monetizationType === 'freemium_iap'
      ) {
        app.monetizationType = patch.monetizationType;
      }
      if (typeof patch.primaryGenre === 'string' && patch.primaryGenre.trim()) {
        app.primaryGenre = patch.primaryGenre.trim().slice(0, 60);
      }
      if (typeof patch.descriptionSnippet === 'string') {
        app.descriptionSnippet = patch.descriptionSnippet.trim().slice(0, 600);
      }
      if (typeof patch.priceUsd === 'number' && Number.isFinite(patch.priceUsd) && patch.priceUsd > 0 && patch.priceUsd <= 999) {
        const cleanPrice = Number(patch.priceUsd.toFixed(2));
        const formatted = `$${cleanPrice.toFixed(2)}`;
        let updatedAny = false;
        for (const r of state.rankings) {
          if (r.appId === app.id && r.country === 'us') {
            r.price = cleanPrice;
            r.formattedPrice = formatted;
            updatedAny = true;
          }
        }
        if (!updatedAny) {
          for (const r of state.rankings) {
            if (r.appId === app.id) {
              r.price = cleanPrice;
              r.formattedPrice = formatted;
              break;
            }
          }
        }
      }
      recordEdgeAudit('APP_EDIT', app.name, `Diff ${app.soloBuildDifficulty}/10 · ${app.estimatedMvpWeeks}w · ${app.backendDependency}`);
      const rank =
        state.rankings.find((r) => r.appId === app.id && r.country === 'us') ??
        state.rankings.find((r) => r.appId === app.id);
      return jsonResponse({
        app: {
          ...app,
          primaryPriceUsd: rank?.price ?? 4.99,
          formattedPrice: rank?.formattedPrice ?? '$4.99',
        },
      });
    }

    if (method === 'POST' && path === '/api/admin/apps/bulk') {
      const body = (await request.json().catch(() => ({}))) as {
        appIds?: string[];
        backendDependency?: BackendDependency;
        soloBuildDifficulty?: number;
      };
      const ids = new Set(Array.isArray(body.appIds) ? body.appIds.map(String) : []);
      if (!ids.size) return jsonResponse({ error: 'Select at least one app.' }, 400);
      let updatedCount = 0;
      for (const app of state.apps) {
        if (!ids.has(app.id)) continue;
        if (
          body.backendDependency === 'local_only' ||
          body.backendDependency === 'light_cloud' ||
          body.backendDependency === 'heavy_backend'
        ) {
          app.backendDependency = body.backendDependency;
        }
        if (typeof body.soloBuildDifficulty === 'number' && Number.isFinite(body.soloBuildDifficulty)) {
          app.soloBuildDifficulty = Math.min(10, Math.max(1, Math.round(body.soloBuildDifficulty)));
        }
        updatedCount += 1;
      }
      recordEdgeAudit('CATALOG_BULK_EDIT', `${updatedCount} Apps`, 'Bulk updated catalog attributes');
      return jsonResponse({ updatedCount });
    }

    if (method === 'POST' && path === '/api/admin/teardowns/promote') {
      const body = (await request.json().catch(() => ({}))) as { appId?: string };
      const app = state.apps.find((a) => a.id === String(body.appId || ''));
      if (!app) return jsonResponse({ error: 'Catalog app not found.' }, 404);
      const existing = state.teardowns.find((t) => t.appId === app.id);
      if (existing) return jsonResponse({ teardown: { ...existing, app } }, 201);
      const appRankings = state.rankings.filter((r) => r.appId === app.id);
      const synthesized = synthesizeDetailedTeardown(app, appRankings);
      state.teardowns.unshift(synthesized);
      recordEdgeAudit('EDITORIAL_PROMOTE', app.name, 'Promoted catalog teardown into Editorial Workbench');
      return jsonResponse({ teardown: { ...synthesized, app } }, 201);
    }

    if (method === 'GET' && path === '/api/admin/community') {
      const titleByTdId = new Map(state.teardowns.map((t) => [t.id, t.title]));
      const commentCountByHandle = new Map<string, number>();
      for (const c of state.comments) {
        commentCountByHandle.set(c.authorHandle, (commentCountByHandle.get(c.authorHandle) ?? 0) + 1);
      }
      const users: AdminUserSummary[] = Array.from(state.users.values()).map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        handle: u.handle,
        createdAt: u.createdAt,
        voteCount: state.votes.get(u.id)?.size ?? 0,
        commentCount: commentCountByHandle.get(u.handle) ?? 0,
      }));
      const comments = state.comments.map((c) => ({
        ...c,
        teardownTitle: titleByTdId.get(c.teardownId) ?? c.teardownId,
      }));
      const subscribers = Array.from(state.subscriptions.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      return jsonResponse({ users, comments, subscribers });
    }

    const delCommentMatch = path.match(/^\/api\/admin\/comments\/([^/]+)$/);
    if (method === 'DELETE' && delCommentMatch) {
      const id = decodeURIComponent(delCommentMatch[1]);
      const idx = state.comments.findIndex((c) => c.id === id);
      if (idx < 0) return jsonResponse({ error: 'Comment not found.' }, 404);
      const [removed] = state.comments.splice(idx, 1);
      recordEdgeAudit('COMMENT_MODERATE', removed.authorHandle, `Removed comment "${removed.body.slice(0, 60)}"`);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && path === '/api/admin/arsenal') {
      const body = (await request.json().catch(() => ({}))) as {
        repoFullName?: string;
        description?: string;
        primaryLanguage?: string;
        categoryTag?: GithubCategoryTag;
        aiIndieUseCase?: string;
        stars?: number;
      };
      const cleanRepo = String(body.repoFullName || '')
        .trim()
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\/+$/, '');
      if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleanRepo)) {
        return jsonResponse(
          { error: 'Repository must be formatted as owner/repo (e.g. groue/GRDB.swift).' },
          400,
        );
      }
      const tool: GithubTool = {
        repoFullName: cleanRepo,
        htmlUrl: `https://github.com/${cleanRepo}`,
        description: String(body.description || '').trim().slice(0, 260) || 'Curated open-source indie library.',
        stars: Math.max(0, Math.round(Number(body.stars) || 1200)),
        recentStarGrowth: 85,
        primaryLanguage: String(body.primaryLanguage || 'Swift').trim().slice(0, 30),
        categoryTag: body.categoryTag || 'local-db',
        aiIndieUseCase:
          String(body.aiIndieUseCase || '').trim().slice(0, 280) ||
          'Accelerates solo mobile MVP implementation.',
        matchedTeardownSlugs: [],
        lastSyncedAt: new Date().toISOString(),
      };
      state.githubTools = [
        tool,
        ...state.githubTools.filter(
          (t) => t.repoFullName.toLowerCase() !== cleanRepo.toLowerCase(),
        ),
      ];
      recordEdgeAudit('ARSENAL_ADD', cleanRepo, `Added ${tool.primaryLanguage} repo (${tool.categoryTag})`);
      return jsonResponse({ tool }, 201);
    }

    const delArsenalMatch = path.match(/^\/api\/admin\/arsenal\/(.+)$/);
    if (method === 'DELETE' && delArsenalMatch) {
      const repo = decodeURIComponent(delArsenalMatch[1]).toLowerCase();
      const before = state.githubTools.length;
      state.githubTools = state.githubTools.filter((t) => t.repoFullName.toLowerCase() !== repo);
      if (state.githubTools.length === before) {
        return jsonResponse({ error: 'Repository not found.' }, 404);
      }
      recordEdgeAudit('ARSENAL_REMOVE', repo, 'Removed repository from Indie Arsenal');
      return jsonResponse({ ok: true });
    }

    if (method === 'PATCH' && path === '/api/admin/settings') {
      const body = (await request.json().catch(() => ({}))) as Partial<SiteSettings> & {
        newPasscode?: string;
      };
      const cur = state.settings;
      if (typeof body.authWallEnabled === 'boolean') cur.authWallEnabled = body.authWallEnabled;
      if (typeof body.featuredAppSlug === 'string' && body.featuredAppSlug.trim()) {
        cur.featuredAppSlug = body.featuredAppSlug.trim().slice(0, 160);
      }
      if (body.defaultCountry && isCountryCode(body.defaultCountry)) {
        cur.defaultCountry = body.defaultCountry;
      }
      if (typeof body.announcementText === 'string') {
        cur.announcementText = body.announcementText.trim().slice(0, 200);
      }
      if (typeof body.announcementHref === 'string') {
        const href = body.announcementHref.trim();
        cur.announcementHref =
          href.startsWith('/') || isSafeHttpUrl(href) ? href.slice(0, 200) : '/insights';
      }
      if (typeof body.seoTagline === 'string' && body.seoTagline.trim()) {
        cur.seoTagline = body.seoTagline.trim().slice(0, 200);
      }
      if (typeof body.newPasscode === 'string' && body.newPasscode.trim()) {
        const nextPass = body.newPasscode.trim();
        if (nextPass.length < 6 || nextPass.length > 128) {
          return jsonResponse(
            { error: 'New admin passcode must be between 6 and 128 characters.' },
            400,
          );
        }
        const salt = crypto.randomUUID();
        state.adminPassSalt = salt;
        state.adminPassHash = await sha256Hex(`${salt}:${nextPass}`);
        recordEdgeAudit('SECURITY_ROTATE', 'Admin Passcode', 'Updated studio passcode hash');
      }
      cur.updatedAt = new Date().toISOString();
      recordEdgeAudit(
        'SETTINGS_UPDATE',
        'Site Configuration',
        `Auth Wall: ${cur.authWallEnabled ? 'ON' : 'OFF'} · Featured: ${cur.featuredAppSlug}`,
      );
      return jsonResponse({ settings: { ...cur } });
    }
  }

  // 5. POST /api/teardowns/:id/vote
  const voteMatch = path.match(/^\/api\/teardowns\/([^/]+)\/vote$/);
  if (method === 'POST' && voteMatch) {
    const user = await verifyUserToken(request, secret);
    if (!user) return jsonResponse({ error: 'Please sign in to vote.' }, 401);
    const td = ensureEdgeTeardown(decodeURIComponent(voteMatch[1]));
    if (!td) return jsonResponse({ error: 'Teardown not found.' }, 404);
    const body = (await request.json().catch(() => ({}))) as { voteType?: VoteType };
    const voteType = body.voteType;
    if (
      voteType !== 'worth_building' &&
      voteType !== 'too_crowded' &&
      voteType !== 'building_now'
    ) {
      return jsonResponse({ error: 'Invalid vote type.' }, 400);
    }
    const userVotes = state.votes.get(user.id) ?? new Map<string, VoteType>();
    const prev = userVotes.get(td.id);
    if (prev !== voteType) {
      if (prev === 'worth_building') td.voteWorthBuilding = Math.max(0, td.voteWorthBuilding - 1);
      if (prev === 'too_crowded') td.voteTooCrowded = Math.max(0, td.voteTooCrowded - 1);
      if (prev === 'building_now') td.voteBuildingNow = Math.max(0, td.voteBuildingNow - 1);
      if (voteType === 'worth_building') td.voteWorthBuilding += 1;
      if (voteType === 'too_crowded') td.voteTooCrowded += 1;
      if (voteType === 'building_now') td.voteBuildingNow += 1;
      userVotes.set(td.id, voteType);
      state.votes.set(user.id, userVotes);
    }
    return jsonResponse({
      voteWorthBuilding: td.voteWorthBuilding,
      voteTooCrowded: td.voteTooCrowded,
      voteBuildingNow: td.voteBuildingNow,
      userVote: voteType,
    });
  }

  // 6. POST /api/teardowns/:id/comments
  const cmtMatch = path.match(/^\/api\/teardowns\/([^/]+)\/comments$/);
  if (method === 'POST' && cmtMatch) {
    const user = await verifyUserToken(request, secret);
    if (!user) return jsonResponse({ error: 'Please sign in to comment.' }, 401);
    const td = ensureEdgeTeardown(decodeURIComponent(cmtMatch[1]));
    if (!td) return jsonResponse({ error: 'Teardown not found.' }, 404);
    const body = (await request.json().catch(() => ({}))) as { body?: string };
    const text = String(body.body || '').trim();
    if (text.length < 3 || text.length > 1000) {
      return jsonResponse({ error: 'Comment must be 3–1000 characters.' }, 400);
    }
    const comment: TeardownComment = {
      id: `cmt_${Date.now()}`,
      teardownId: td.id,
      authorName: user.name,
      authorHandle: user.handle,
      body: text,
      createdAt: new Date().toISOString(),
    };
    state.comments.unshift(comment);
    return jsonResponse({ comment }, 201);
  }

  // 7. GET /api/teardowns/:slug (published custom OR on-demand 1,000-app detailed synthesis)
  const slugMatch = path.match(/^\/api\/teardowns\/([^/]+)$/);
  if (method === 'GET' && slugMatch) {
    const slug = decodeURIComponent(slugMatch[1]);
    let td = state.teardowns.find((t) => t.slug === slug && isPublishedTeardown(t));
    let app: AppRecord | undefined;
    let isEditorial = false;

    if (td) {
      app = state.apps.find((a) => a.id === td!.appId);
      isEditorial = true;
    } else {
      app = state.apps.find(
        (a) =>
          (a.teardownSlug || slugifyAppName(a.name, a.storeId, a.platform)) === slug,
      );
      if (app) {
        const appRankings = state.rankings.filter((r) => r.appId === app!.id);
        td = synthesizeDetailedTeardown(app, appRankings);
      }
    }

    if (!td || !app) return jsonResponse({ error: 'Teardown report not found.' }, 404);

    const crossRegionPrices = state.rankings.filter((r) => r.appId === app!.id);
    if (isEditorial) {
      td = enrichEditorialTeardown(app, td, crossRegionPrices);
    }

    const user = await verifyUserToken(request, secret);
    const unlocked = Boolean(user) || !state.settings.authWallEnabled;
    const split = splitTeardownMarkdown(td.markdownContent);
    const userVote = user ? state.votes.get(user.id)?.get(td.id) ?? null : null;
    const matchedSet = new Set(
      td.techStack.matchedGithubRepos.map((r) => r.toLowerCase()),
    );
    const matchedTools = state.githubTools.filter(
      (tool) =>
        matchedSet.has(tool.repoFullName.toLowerCase()) ||
        tool.matchedTeardownSlugs.includes(td.slug),
    );

    return jsonResponse({
      unlocked,
      userVote,
      app,
      crossRegionPrices,
      comments: state.comments.filter((c) => c.teardownId === td.id),
      matchedTools: unlocked
        ? matchedTools
        : matchedTools.map((t) => ({
            repoFullName: t.repoFullName,
            stars: t.stars,
            categoryTag: t.categoryTag,
            primaryLanguage: t.primaryLanguage,
          })),
      teardown: {
        id: td.id,
        appId: td.appId,
        slug: td.slug,
        status: td.status,
        title: td.title,
        tldrSummary: td.tldrSummary,
        targetPersona: td.targetPersona,
        moatType: td.moatType,
        payReasonTags: td.payReasonTags,
        screenshots: td.screenshots?.length ? td.screenshots : app.screenshots,
        readMinutes: estimateReadMinutes(td.markdownContent),
        groundingSources: td.groundingSources ?? [],
        viewCount: td.viewCount,
        voteWorthBuilding: td.voteWorthBuilding,
        voteTooCrowded: td.voteTooCrowded,
        voteBuildingNow: td.voteBuildingNow,
        publishedAt: td.publishedAt,
        publicMarkdown: split.publicMarkdown,
        hasGate: split.hasGate,
        gatedMarkdown: unlocked ? split.gatedMarkdown : null,
        painPoints: unlocked ? td.painPoints : [],
        painPointCount: td.painPoints.length,
        techStack: unlocked ? td.techStack : null,
      },
    });
  }

  // 8. Arsenal
  if (method === 'GET' && path === '/api/arsenal') {
    return jsonResponse({
      tools: state.githubTools,
      lastSyncedAt: state.lastGithubSyncAt,
    });
  }

  if (method === 'POST' && path === '/api/arsenal/sync') {
    state.lastGithubSyncAt = new Date().toISOString();
    return jsonResponse({
      syncedCount: state.githubTools.length,
      tools: state.githubTools,
      lastSyncedAt: state.lastGithubSyncAt,
    });
  }

  // 9. Auth routes
  if (method === 'POST' && path === '/api/auth/register') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
      name?: string;
    };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
    }
    if (password.length < 6) {
      return jsonResponse(
        { error: 'Password must be at least 6 characters.' },
        400,
      );
    }
    const name = String(body.name || '').trim() || email.split('@')[0];
    const handle = `@${name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'indiedev'}`;
    const salt = crypto.randomUUID();
    const passHash = await sha256Hex(`${salt}:${password}`);
    const user: AuthUser = {
      id: `usr_${crypto.randomUUID().slice(0, 12)}`,
      email,
      name,
      handle,
    };
    state.users.set(email, { ...user, passHash, salt, createdAt: new Date().toISOString() });
    const token = await signUserToken(user, secret);
    return jsonResponse({ user, token }, 201);
  }

  if (method === 'POST' && path === '/api/auth/login') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
    };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const record = state.users.get(email);
    if (!record) {
      return jsonResponse({ error: 'Invalid email or password.' }, 401);
    }
    const hash = await sha256Hex(`${record.salt}:${password}`);
    if (hash !== record.passHash) {
      return jsonResponse({ error: 'Invalid email or password.' }, 401);
    }
    const user: AuthUser = {
      id: record.id,
      email: record.email,
      name: record.name,
      handle: record.handle,
    };
    const token = await signUserToken(user, secret);
    return jsonResponse({ user, token });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    return jsonResponse({ ok: true });
  }

  // 10. Newsletter
  if (method === 'GET' && path === '/api/newsletter/stats') {
    return jsonResponse({ subscriberCount: 412 + state.subscriptions.size });
  }

  if (method === 'POST' && path === '/api/newsletter/subscribe') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      focusCountries?: string[];
      onlyLocalFirstApps?: boolean;
    };
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
    }
    const focusCountries = (body.focusCountries ?? ['us', 'jp']).filter(
      (c): c is CountryCode => isCountryCode(c),
    );
    const pref: NewsletterPreference = {
      email,
      focusCountries: focusCountries.length ? focusCountries : ['us', 'jp'],
      onlyLocalFirstApps: Boolean(body.onlyLocalFirstApps),
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    state.subscriptions.set(email, pref);
    return jsonResponse(
      {
        subscription: pref,
        subscriberCount: 412 + state.subscriptions.size,
      },
      201,
    );
  }

  // 11. Public Market Intelligence Big Screen, Global Quick Search & Site Settings
  if (method === 'GET' && path === '/api/intelligence') {
    const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
    const cParam = (url.searchParams.get('country') || 'all').toLowerCase();
    const genre = url.searchParams.get('genre') || 'all';
    const platform: PlatformFilter =
      pParam === 'ios' || pParam === 'android' ? pParam : 'all';
    const country: CountryCode | 'all' =
      cParam !== 'all' && isCountryCode(cParam) ? cParam : 'all';
    return jsonResponse(
      buildIntelligenceDashboard(state.apps, state.rankings, { platform, country, genre }),
    );
  }

  if (method === 'GET' && path === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 12) || 12));
    const priceByApp = new Map<string, string>();
    for (const r of state.rankings) {
      if (!priceByApp.has(r.appId) || r.country === 'us') {
        priceByApp.set(r.appId, r.formattedPrice);
      }
    }
    const results = state.apps
      .filter((a) => {
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.developer.toLowerCase().includes(q) ||
          a.primaryGenre.toLowerCase().includes(q) ||
          a.storeId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.ratingCount - a.ratingCount)
      .slice(0, limit)
      .map((a) => ({
        appId: a.id,
        name: a.name,
        developer: a.developer,
        platform: a.platform,
        primaryGenre: a.primaryGenre,
        storeId: a.storeId,
        slug: a.teardownSlug || slugifyAppName(a.name, a.storeId, a.platform),
        iconUrl: a.iconUrl,
        iconAccent: a.iconAccent,
        averageRating: a.averageRating,
        ratingCount: a.ratingCount,
        formattedPrice: priceByApp.get(a.id) || '$4.99',
        soloBuildDifficulty: a.soloBuildDifficulty,
      }));
    return jsonResponse({ results });
  }

  if (method === 'GET' && path === '/api/settings') {
    return jsonResponse({ settings: { ...state.settings } });
  }

  // 12. 4-Hour Automated Market Intelligence Scanner Status & Trigger
  if (method === 'GET' && path === '/api/scanner/status') {
    if (state.autoScanEnabled && !state.isScanning && isScanDue(state.lastScanAt)) {
      const bg = runEdgeSixMarketScan('edge_auto').catch(() => {});
      if (typeof context.waitUntil === 'function') {
        context.waitUntil(bg);
      }
    }
    return jsonResponse(getEdgeScannerStatus());
  }

  if (method === 'POST' && path === '/api/scanner/run') {
    const body = (await request.json().catch(() => ({}))) as { trigger?: string };
    const cronHeader = (request.headers.get('x-cron-secret') || '').trim();
    const isCron = Boolean(env.CRON_SECRET && cronHeader && cronHeader === env.CRON_SECRET);
    const trigger: ScanTriggerSource = isCron
      ? 'cron'
      : body.trigger === 'scheduled'
        ? 'scheduled'
        : 'manual';
    const run = await runEdgeSixMarketScan(trigger);
    return jsonResponse({
      run,
      status: getEdgeScannerStatus(),
    });
  }

  // 13. Indie Developer Success Case Studies & 4-Hour Thinking-API Writer Pipeline
  if (method === 'GET' && path === '/api/cases/pipeline/status') {
    return jsonResponse(getEdgeCasePipelineStatus());
  }

  if (method === 'GET' && path === '/api/cases') {
    const category = url.searchParams.get('category') || 'all';
    const pParam = (url.searchParams.get('platform') || 'all').toLowerCase();
    const platform: CaseStudyPlatform | 'all' =
      pParam === 'ios' || pParam === 'android' || pParam === 'cross_platform' || pParam === 'web_mobile'
        ? pParam
        : 'all';
    const mParam = (url.searchParams.get('monetization') || 'all').toLowerCase();
    const monetization: CaseStudyMonetization | 'all' =
      mParam === 'paid_upfront' || mParam === 'subscription' || mParam === 'hybrid' || mParam === 'lifetime'
        ? mParam
        : 'all';
    const sortParam = (url.searchParams.get('sortBy') || 'newest').toLowerCase();
    const sortBy = sortParam === 'revenue' || sortParam === 'views' ? sortParam : 'newest';
    const q = url.searchParams.get('q') || '';
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 24) || 24));
    const filtered = filterCaseStudies(state.caseStudies, {
      category,
      platform,
      monetization,
      q,
      sortBy,
    });
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(totalPages, Math.max(1, Number(url.searchParams.get('page') || 1) || 1));
    const start = (page - 1) * limit;
    return jsonResponse({
      cases: filtered.slice(start, start + limit),
      total,
      page,
      totalPages,
      metrics: computeCaseStudyMetrics(state.caseStudies),
    });
  }

  if (method === 'POST' && path === '/api/cases') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const polishWithThinking = Boolean(body.polishWithThinking);
    try {
      if (polishWithThinking) {
        const apiKey = env.GEMINI_API_KEY?.trim();
        if (!apiKey) {
          return jsonResponse(
            {
              error:
                'GEMINI_API_KEY is not configured in Cloudflare Pages secrets. Configure GEMINI_API_KEY to polish articles with the Thinking API, or submit structured markdownContent directly.',
            },
            503,
          );
        }
        const polished = await polishEdgeCaseWithThinking(apiKey, body, {
          sourceOrigin: 'api_upload',
        });
        const saved = upsertEdgeCaseStudies([polished]);
        return jsonResponse({ item: saved[0] ?? polished, polishedWithThinking: true }, 201);
      }
      const normalized = normalizeCaseStudyInput(body, {
        sourceOrigin: 'api_upload',
        aiModel: String(body.aiModel || 'External API / Direct Upload'),
      });
      const saved = upsertEdgeCaseStudies([normalized]);
      return jsonResponse({ item: saved[0] ?? normalized, polishedWithThinking: false }, 201);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Unable to publish case study.' },
        400,
      );
    }
  }

  if (method === 'POST' && path === '/api/cases/batch-generate') {
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            'GEMINI_API_KEY is not configured in Cloudflare Pages secrets. Add GEMINI_API_KEY to run the 4-hour 10-case Google Search & Thinking-API writer batch.',
          status: getEdgeCasePipelineStatus(),
        },
        503,
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      batchSize?: number;
      topicHint?: string;
      trigger?: string;
    };
    const targetCount = Math.min(10, Math.max(1, Number(body.batchSize ?? CASE_BATCH_SIZE) || CASE_BATCH_SIZE));
    const trigger: CaseStudyBatchRun['trigger'] =
      body.trigger === 'cron'
        ? 'cron'
        : body.trigger === 'scheduled_4h' || body.trigger === 'scheduled'
          ? 'scheduled_4h'
          : 'manual_batch';
    const themes = [
      'Paid iOS & macOS Solo Utility Apps',
      'Local-First & On-Device AI Indie Apps',
      'Android Paid Utilities & Power-User Tools',
      'Bootstrapped Mobile Subscriptions & Hybrid Lifetime Apps',
    ];
    const theme = body.topicHint?.trim() || themes[edgeCaseThemeIdx++ % themes.length];
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    const batchId = `casebatch_${crypto.randomUUID().slice(0, 10)}`;
    state.isCaseBatchRunning = true;

    try {
      const existingProducts = state.caseStudies.map((c) => c.productName).join(', ');
      const searchRes = await callEdgeGemini(apiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Search the web and list ${targetCount + 2} real, documented successful solo/indie developer app case studies on the topic: ${theme}. Exclude: ${existingProducts}. Include founder name, handle, product name, URL, platform, category, reported revenue, monetization model, tech stack, and detailed factual brief.`,
              },
            ],
          },
        ],
        tools: [{ google_search: {} }],
      });

      const extractRes = await callEdgeGemini(apiKey, {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Convert these research notes into JSON {"candidates":[{"founderName","founderHandle","founderLocation","productName","productUrl","platform","category","revenueLabel","monetizationModel","buildTimeLabel","teamSize","techStack","rawBrief"}]}:\n\n${searchRes.text}`,
              },
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      });

      const parsed = JSON.parse(extractRes.text) as {
        candidates?: Array<RawCaseStudyInput & { productName: string; founderName: string; rawBrief?: string }>;
      };
      const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
      const unique = deduplicateCaseCandidates(state.caseStudies, candidates).slice(0, targetCount);

      const polished: IndieCaseStudy[] = [];
      for (let i = 0; i < unique.length; i += 2) {
        const chunk = unique.slice(i, i + 2);
        const settled = await Promise.allSettled(
          chunk.map((c) =>
            polishEdgeCaseWithThinking(
              apiKey,
              { ...c, rawNotes: c.rawBrief },
              {
                sourceOrigin: trigger === 'manual_batch' ? 'manual_batch' : 'scheduled_4h',
                batchId,
                groundingSources: searchRes.groundingSources,
              },
            ),
          ),
        );
        for (const s of settled) {
          if (s.status === 'fulfilled') polished.push(s.value);
        }
      }

      if (polished.length === 0) {
        throw new Error('Thinking API produced 0 valid case study articles.');
      }
      const saved = upsertEdgeCaseStudies(polished);
      const completedAt = new Date().toISOString();
      const run: CaseStudyBatchRun = {
        id: batchId,
        trigger,
        status: saved.length >= targetCount ? 'completed' : 'partial',
        startedAt,
        completedAt,
        durationMs: Math.max(1, Date.now() - startedMs),
        targetCount,
        searchedCount: candidates.length,
        polishedCount: polished.length,
        publishedCount: saved.length,
        searchTheme: theme,
        aiModel: 'gemini-4-hydrogen (Thinking HIGH)',
        publishedSlugs: saved.map((c) => c.slug),
        summary: `Searched ${candidates.length} samples · Thinking-API polished & uploaded ${saved.length}/${targetCount} cases (${theme}).`,
      };
      state.lastCaseBatchAt = completedAt;
      state.caseBatchHistory.unshift(run);
      return jsonResponse({ run, published: saved, status: getEdgeCasePipelineStatus() }, 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Case study batch failed.';
      return jsonResponse({ error: msg, status: getEdgeCasePipelineStatus() }, 502);
    } finally {
      state.isCaseBatchRunning = false;
    }
  }

  const caseSlugMatch = path.match(/^\/api\/cases\/([^/]+)$/);
  if (method === 'GET' && caseSlugMatch) {
    const slug = decodeURIComponent(caseSlugMatch[1]);
    const item = state.caseStudies.find((c) => c.slug === slug && c.status === 'published');
    if (!item) return jsonResponse({ error: 'Indie developer case study not found.' }, 404);
    item.viewCount += 1;
    const related = state.caseStudies
      .filter((c) => c.slug !== item.slug && c.status === 'published')
      .sort(
        (a, b) =>
          Number(b.category === item.category) - Number(a.category === item.category) ||
          b.monthlyRevenueUsd - a.monthlyRevenueUsd,
      )
      .slice(0, 3);
    return jsonResponse({ item, related });
  }

  return jsonResponse({ error: 'API route not found.' }, 404);
}
