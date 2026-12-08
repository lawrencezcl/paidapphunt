import { FULL_CATALOG } from '../../src/data/catalogLoader';
import {
  SEED_COMMENTS,
  SEED_SNAPSHOT_DATE,
  SEED_TEARDOWNS,
} from '../../src/data/seedCatalog';
import {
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
import {
  enrichEditorialTeardown,
  synthesizeDetailedTeardown,
} from '../../src/lib/teardownSynthesizer';
import type {
  AppRecord,
  AuthUser,
  BackendDependency,
  ChartType,
  CountryCode,
  CrossCountryMatrixRow,
  DailyRanking,
  GithubTool,
  NewsletterPreference,
  PlatformFilter,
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
}

interface PagesContext {
  request: Request;
  env: EdgeEnv;
}

// Per-isolate warm cache initialized from full 1,000-app (500 iOS + 500 Android) catalog
const state = {
  apps: structuredClone(FULL_CATALOG.apps) as AppRecord[],
  rankings: structuredClone(FULL_CATALOG.rankings) as DailyRanking[],
  teardowns: structuredClone(SEED_TEARDOWNS) as TeardownRecord[],
  githubTools: structuredClone(FULL_CATALOG.githubTools) as GithubTool[],
  comments: structuredClone(SEED_COMMENTS) as TeardownComment[],
  users: new Map<string, AuthUser & { passHash: string; salt: string }>(),
  votes: new Map<string, Map<string, VoteType>>(),
  subscriptions: new Map<string, NewsletterPreference>(),
  adminPassHash: '' as string,
  adminPassSalt: '' as string,
  lastAppleSyncAt: `${SEED_SNAPSHOT_DATE}T02:00:00Z`,
  lastGithubSyncAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
};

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
      return jsonResponse({ ok: true });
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
    const unlocked = Boolean(user);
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
    state.users.set(email, { ...user, passHash, salt });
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

  return jsonResponse({ error: 'API route not found.' }, 404);
}
