import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_MEDIA } from '../src/data/appMedia';
import { FULL_CATALOG } from '../src/data/catalogLoader';
import {
  SEED_COMMENTS,
  SEED_SNAPSHOT_DATE,
  SEED_TEARDOWNS,
} from '../src/data/seedCatalog';
import {
  computeArbitrageSignal,
  estimateReadMinutes,
  isPublishedTeardown,
  isSafeHttpUrl,
  slugifyAppName,
} from '../src/lib/radar';
import {
  enrichEditorialTeardown,
  synthesizeDetailedTeardown,
} from '../src/lib/teardownSynthesizer';
import type {
  AdminAuthStatus,
  AppRecord,
  AuthUser,
  BackendDependency,
  ChartRow,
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
} from '../src/types/radar';

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
}

interface StoredSession {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface AdminSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

interface PersistentState {
  apps: AppRecord[];
  rankings: DailyRanking[];
  teardowns: TeardownRecord[];
  githubTools: GithubTool[];
  comments: TeardownComment[];
  users: StoredUser[];
  userVotes: Record<string, Record<string, VoteType>>; // userId -> teardownId -> voteType
  subscriptions: Record<string, NewsletterPreference>; // email -> pref
  adminPasscodeHash?: string;
  adminPasscodeSalt?: string;
  lastAppleSyncAt: string;
  lastGithubSyncAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'runtime-store.json');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const sessions = new Map<string, StoredSession>();
const adminSessions = new Map<string, AdminSession>();

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function createInitialState(): PersistentState {
  return {
    apps: structuredClone(FULL_CATALOG.apps),
    rankings: structuredClone(FULL_CATALOG.rankings),
    teardowns: structuredClone(SEED_TEARDOWNS),
    githubTools: structuredClone(FULL_CATALOG.githubTools),
    comments: structuredClone(SEED_COMMENTS),
    users: [],
    userVotes: {},
    subscriptions: {},
    lastAppleSyncAt: `${SEED_SNAPSHOT_DATE}T02:00:00Z`,
    lastGithubSyncAt: `${SEED_SNAPSHOT_DATE}T02:05:00Z`,
  };
}

class RadarStore {
  private state: PersistentState;

  constructor() {
    this.state = this.load();
  }

  private load(): PersistentState {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistentState>;
        const defaults = createInitialState();

        const loadedApps = (parsed.apps?.length ? parsed.apps : defaults.apps).map((a) => {
          const media = APP_MEDIA[a.storeId];
          return {
            ...a,
            iconUrl: a.iconUrl || media?.iconUrl || '',
            screenshots: a.screenshots?.length ? a.screenshots : (media?.screenshots ?? []),
            hasTeardown: true,
            teardownSlug: a.teardownSlug || slugifyAppName(a.name, a.storeId, a.platform),
          };
        });

        // Upgrade older runtime-store.json seamlessly with all 1,000 iOS + Android catalog apps
        const appById = new Map<string, AppRecord>(loadedApps.map((a) => [a.id, a]));
        for (const defApp of defaults.apps) {
          if (!appById.has(defApp.id)) {
            appById.set(defApp.id, defApp);
          }
        }
        const mergedApps = Array.from(appById.values());

        const defaultRankByKey = new Map(
          defaults.rankings.map((r) => [`${r.appId}:${r.country}:${r.chartType}`, r]),
        );
        const loadedRankings = (parsed.rankings?.length ? [...parsed.rankings] : []).map(
          (r) => {
            if (r.appId.startsWith('aos_')) {
              const fresh = defaultRankByKey.get(`${r.appId}:${r.country}:${r.chartType}`);
              if (fresh) {
                return { ...r, price: fresh.price, formattedPrice: fresh.formattedPrice };
              }
            }
            return r;
          },
        );
        const rankingKeys = new Set(
          loadedRankings.map((r) => `${r.appId}:${r.country}:${r.chartType}`),
        );
        for (const defRank of defaults.rankings) {
          const key = `${defRank.appId}:${defRank.country}:${defRank.chartType}`;
          if (!rankingKeys.has(key)) {
            rankingKeys.add(key);
            loadedRankings.push(defRank);
          }
        }

        const loadedTeardowns: TeardownRecord[] = (
          parsed.teardowns?.length ? parsed.teardowns : defaults.teardowns
        ).map((t): TeardownRecord => {
          const storeId = t.appId.replace(/^ios_/, '');
          const media = APP_MEDIA[storeId];
          return {
            ...t,
            status: t.status === 'draft' || t.status === 'published' ? t.status : 'published',
            screenshots: t.screenshots?.length ? t.screenshots : (media?.screenshots ?? []),
            aiModel: t.aiModel ?? 'gemini-4-hydrogen',
            aiGeneratedAt: t.aiGeneratedAt ?? `${t.publishedAt}T08:00:00Z`,
          };
        });

        const existingTdIds = new Set(loadedTeardowns.map((t) => t.id));
        for (const seedTd of defaults.teardowns) {
          if (!existingTdIds.has(seedTd.id)) {
            loadedTeardowns.push(seedTd);
          }
        }

        const toolMap = new Map<string, GithubTool>(
          (parsed.githubTools?.length ? parsed.githubTools : defaults.githubTools).map((t) => [
            t.repoFullName.toLowerCase(),
            t,
          ]),
        );
        for (const defTool of defaults.githubTools) {
          if (!toolMap.has(defTool.repoFullName.toLowerCase())) {
            toolMap.set(defTool.repoFullName.toLowerCase(), defTool);
          }
        }

        return {
          ...defaults,
          ...parsed,
          apps: mergedApps,
          rankings: loadedRankings,
          teardowns: loadedTeardowns,
          githubTools: Array.from(toolMap.values()),
          comments: parsed.comments ?? defaults.comments,
          users: parsed.users ?? [],
          userVotes: parsed.userVotes ?? {},
          subscriptions: parsed.subscriptions ?? {},
        };
      }
    } catch {
      // Fall back to fresh seed state if file is unreadable
    }
    return createInitialState();
  }

  private save(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmp, STORE_PATH);
    } catch {
      // Keep running in memory if filesystem is read-only
    }
  }

  private syncAppTeardownFlags(): void {
    const publishedByApp = new Map<string, TeardownRecord>();
    for (const td of this.state.teardowns) {
      if (isPublishedTeardown(td)) {
        publishedByApp.set(td.appId, td);
      }
    }
    this.state.apps = this.state.apps.map((app) => {
      const pub = publishedByApp.get(app.id);
      return {
        ...app,
        hasTeardown: true,
        teardownSlug:
          pub?.slug ||
          app.teardownSlug ||
          slugifyAppName(app.name, app.storeId, app.platform),
      };
    });
  }

  public getCatalogTotals(): { all: number; ios: number; android: number } {
    let ios = 0;
    let android = 0;
    for (const app of this.state.apps) {
      if (app.platform === 'android') android += 1;
      else ios += 1;
    }
    return { all: ios + android, ios, android };
  }

  public getChartRows(
    country: CountryCode,
    chartType: ChartType,
    platform: PlatformFilter = 'all',
  ): {
    rows: ChartRow[];
    lastSyncedAt: string;
    totalTeardowns: number;
    catalogTotals: { all: number; ios: number; android: number };
  } {
    const publishedByApp = new Map<string, TeardownRecord>();
    for (const td of this.state.teardowns) {
      if (isPublishedTeardown(td)) {
        publishedByApp.set(td.appId, td);
      }
    }

    const appMap = new Map<string, AppRecord>(
      this.state.apps.map((a): [string, AppRecord] => {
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
    for (const r of this.state.rankings) {
      if (r.chartType !== chartType) continue;
      const existing = crossRegionMap.get(r.appId) ?? {};
      existing[r.country] = r.rank;
      crossRegionMap.set(r.appId, existing);
    }

    const rows: ChartRow[] = this.state.rankings
      .filter((r) => r.country === country && r.chartType === chartType)
      .map((ranking) => {
        const app = appMap.get(ranking.appId);
        if (!app) return null;
        if (platform !== 'all' && app.platform !== platform) return null;
        const crossRegionRanks = crossRegionMap.get(ranking.appId) ?? {
          [country]: ranking.rank,
        };
        return {
          ...ranking,
          app,
          crossRegionRanks,
          arbitrageSignal: computeArbitrageSignal(crossRegionRanks),
        };
      })
      .filter((row): row is ChartRow => row !== null)
      .sort((a, b) => a.rank - b.rank || b.app.ratingCount - a.app.ratingCount);

    const catalogTotals = this.getCatalogTotals();
    return {
      rows,
      lastSyncedAt: this.state.lastAppleSyncAt,
      totalTeardowns: catalogTotals.all,
      catalogTotals,
    };
  }

  public getCrossCountryMatrix(
    chartType: ChartType,
    platform: PlatformFilter = 'all',
  ): {
    rows: CrossCountryMatrixRow[];
    lastSyncedAt: string;
    totalTeardowns: number;
    catalogTotals: { all: number; ios: number; android: number };
  } {
    const publishedByApp = new Map<string, TeardownRecord>();
    for (const td of this.state.teardowns) {
      if (isPublishedTeardown(td)) {
        publishedByApp.set(td.appId, td);
      }
    }

    const appMap = new Map<string, AppRecord>(
      this.state.apps.map((a): [string, AppRecord] => {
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

    for (const r of this.state.rankings) {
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
      const coveredMarketsCount = Object.keys(data.ranks).length;
      rows.push({
        app,
        ranksByCountry: data.ranks,
        pricesByCountry: data.prices,
        numericPriceUsdHint: data.usdHint || 4.99,
        coveredMarketsCount,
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

    const catalogTotals = this.getCatalogTotals();
    return {
      rows,
      lastSyncedAt: this.state.lastAppleSyncAt,
      totalTeardowns: catalogTotals.all,
      catalogTotals,
    };
  }

  public upsertSyncedChart(
    country: CountryCode,
    chartType: ChartType,
    syncedApps: AppRecord[],
    syncedRankings: DailyRanking[],
  ): void {
    const appById = new Map(this.state.apps.map((a) => [a.id, a]));
    for (const incoming of syncedApps) {
      const existing = appById.get(incoming.id);
      if (existing) {
        appById.set(incoming.id, {
          ...existing,
          iconUrl: incoming.iconUrl || existing.iconUrl,
          screenshots: incoming.screenshots.length ? incoming.screenshots : existing.screenshots,
          averageRating: incoming.averageRating || existing.averageRating,
          ratingCount: incoming.ratingCount || existing.ratingCount,
          storeUrl: incoming.storeUrl || existing.storeUrl,
          primaryGenre: incoming.primaryGenre || existing.primaryGenre,
        });
      } else {
        appById.set(incoming.id, {
          ...incoming,
          hasTeardown: true,
          teardownSlug:
            incoming.teardownSlug ||
            slugifyAppName(incoming.name, incoming.storeId, incoming.platform),
        });
      }
    }
    this.state.apps = Array.from(appById.values());

    const prevRankMap = new Map<string, number>();
    for (const r of this.state.rankings) {
      if (r.country === country && r.chartType === chartType) {
        prevRankMap.set(r.appId, r.rank);
      }
    }

    const updatedNewRankings = syncedRankings.map((r) => {
      const prevRank = prevRankMap.get(r.appId);
      const rankDelta =
        typeof prevRank === 'number' ? prevRank - r.rank : 999;
      return { ...r, rankDelta };
    });

    const otherRankings = this.state.rankings.filter(
      (r) => !(r.country === country && r.chartType === chartType && r.appId.startsWith('ios_')),
    );
    this.state.rankings = [...otherRankings, ...updatedNewRankings];
    this.state.lastAppleSyncAt = new Date().toISOString();
    this.save();
  }

  public listTeardowns(options?: {
    platform?: PlatformFilter;
    genre?: string;
    q?: string;
    onlyEasy?: boolean;
    savedIds?: string[];
    page?: number;
    limit?: number;
  }): {
    teardowns: Array<{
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
      isEditorialPick: boolean;
      app: AppRecord;
    }>;
    total: number;
    page: number;
    totalPages: number;
    platformCounts: { all: number; ios: number; android: number };
    genres: string[];
  } {
    const customPublishedByApp = new Map<string, TeardownRecord>();
    for (const td of this.state.teardowns) {
      if (isPublishedTeardown(td)) {
        customPublishedByApp.set(td.appId, td);
      }
    }

    // Index primary US/best ranking per app for fast summary projection
    const primaryRankingByApp = new Map<string, DailyRanking>();
    for (const r of this.state.rankings) {
      const existing = primaryRankingByApp.get(r.appId);
      if (!existing || r.country === 'us') {
        primaryRankingByApp.set(r.appId, r);
      }
    }

    const genreSet = new Set<string>();
    const allItems = this.state.apps.map((app) => {
      genreSet.add(app.primaryGenre);
      const custom = customPublishedByApp.get(app.id);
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
          screenshots: enriched.screenshots.length ? enriched.screenshots : app.screenshots,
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

    const platformCounts = this.getCatalogTotals();
    const platform = options?.platform ?? 'all';
    const genre = (options?.genre ?? 'all').trim();
    const q = (options?.q ?? '').trim().toLowerCase();
    const onlyEasy = Boolean(options?.onlyEasy);
    const savedSet = options?.savedIds?.length ? new Set(options.savedIds) : null;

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

    const limit = Math.min(100, Math.max(1, options?.limit ?? 24));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(totalPages, Math.max(1, options?.page ?? 1));
    const start = (page - 1) * limit;

    return {
      teardowns: filtered.slice(start, start + limit),
      total,
      page,
      totalPages,
      platformCounts,
      genres: Array.from(genreSet).sort((a, b) => a.localeCompare(b)),
    };
  }

  public getTeardownBySlug(slug: string): {
    teardown: TeardownRecord;
    app: AppRecord;
    comments: TeardownComment[];
    crossRegionPrices: DailyRanking[];
    matchedTools: GithubTool[];
  } | null {
    let teardown = this.state.teardowns.find(
      (t) => t.slug === slug && isPublishedTeardown(t),
    );
    let app: AppRecord | undefined;
    let isEditorial = false;

    if (teardown) {
      app = this.state.apps.find((a) => a.id === teardown!.appId);
      if (!app) return null;
      isEditorial = true;
      teardown.viewCount += 1;
      this.save();
    } else {
      // Resolve any of the 1,000 iOS + Android catalog apps on demand with full 6-section forensic teardown
      app = this.state.apps.find(
        (a) =>
          (a.teardownSlug || slugifyAppName(a.name, a.storeId, a.platform)) === slug,
      );
      if (!app) return null;
      const appRankings = this.state.rankings.filter((r) => r.appId === app!.id);
      teardown = synthesizeDetailedTeardown(app, appRankings);
    }

    const comments = this.state.comments
      .filter((c) => c.teardownId === teardown!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const crossRegionPrices = this.state.rankings.filter(
      (r) => r.appId === app!.id,
    );

    const finalTeardown = isEditorial
      ? enrichEditorialTeardown(app, teardown, crossRegionPrices)
      : teardown;

    const matchedRepoSet = new Set(
      finalTeardown.techStack.matchedGithubRepos.map((r) => r.toLowerCase()),
    );
    const matchedTools = this.state.githubTools.filter(
      (tool) =>
        matchedRepoSet.has(tool.repoFullName.toLowerCase()) ||
        tool.matchedTeardownSlugs.includes(finalTeardown.slug),
    );

    return {
      teardown: {
        ...finalTeardown,
        screenshots: finalTeardown.screenshots.length
          ? finalTeardown.screenshots
          : app.screenshots,
      },
      app,
      comments,
      crossRegionPrices,
      matchedTools,
    };
  }

  public saveGeneratedTeardown(app: AppRecord, teardown: TeardownRecord): void {
    const existingAppIdx = this.state.apps.findIndex((a) => a.id === app.id);
    const isPub = isPublishedTeardown(teardown);
    const updatedApp: AppRecord = {
      ...app,
      hasTeardown: isPub,
      teardownSlug: isPub ? teardown.slug : undefined,
    };
    if (existingAppIdx >= 0) {
      const prev = this.state.apps[existingAppIdx];
      this.state.apps[existingAppIdx] = {
        ...prev,
        ...updatedApp,
        iconUrl: updatedApp.iconUrl || prev.iconUrl,
        screenshots: updatedApp.screenshots.length ? updatedApp.screenshots : prev.screenshots,
      };
    } else {
      this.state.apps.unshift(updatedApp);
    }

    const existingTdIdx = this.state.teardowns.findIndex(
      (t) => t.appId === app.id || t.slug === teardown.slug,
    );
    if (existingTdIdx >= 0) {
      const prev = this.state.teardowns[existingTdIdx];
      this.state.teardowns[existingTdIdx] = {
        ...teardown,
        id: prev.id,
        viewCount: prev.viewCount,
        voteWorthBuilding: prev.voteWorthBuilding,
        voteTooCrowded: prev.voteTooCrowded,
        voteBuildingNow: prev.voteBuildingNow,
      };
    } else {
      this.state.teardowns.unshift(teardown);
    }

    // Link matched repos bidirectionally
    const matched = new Set(
      teardown.techStack.matchedGithubRepos.map((r) => r.toLowerCase()),
    );
    for (const tool of this.state.githubTools) {
      if (
        matched.has(tool.repoFullName.toLowerCase()) &&
        !tool.matchedTeardownSlugs.includes(teardown.slug)
      ) {
        tool.matchedTeardownSlugs.push(teardown.slug);
      }
    }

    this.syncAppTeardownFlags();
    this.save();
  }

  // --- Admin Auth & Editorial Studio ---
  private getEnvAdminPasscode(): string | null {
    const val = process.env.ADMIN_PASSCODE?.trim();
    return val && val.length >= 6 ? val : null;
  }

  public getAdminStatus(token: string | undefined): AdminAuthStatus {
    const envPass = this.getEnvAdminPasscode();
    const configured = Boolean(envPass || this.state.adminPasscodeHash);
    return {
      configured,
      requiresSetup: !configured,
      authenticated: this.verifyAdminToken(token),
    };
  }

  public bootstrapAdmin(passcodeRaw: string): { token: string } {
    if (this.getEnvAdminPasscode() || this.state.adminPasscodeHash) {
      throw new Error('Admin passcode is already configured. Please sign in.');
    }
    const passcode = passcodeRaw.trim();
    if (passcode.length < 6 || passcode.length > 128) {
      throw new Error('Admin passcode must be between 6 and 128 characters.');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    this.state.adminPasscodeSalt = salt;
    this.state.adminPasscodeHash = hashPassword(passcode, salt);
    this.save();
    return { token: this.issueAdminSession() };
  }

  public loginAdmin(passcodeRaw: string): { token: string } {
    const passcode = passcodeRaw.trim();
    if (!passcode) {
      throw new Error('Passcode is required.');
    }

    const envPass = this.getEnvAdminPasscode();
    if (envPass) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new Error('Invalid admin passcode.');
      }
      return { token: this.issueAdminSession() };
    }

    if (!this.state.adminPasscodeHash || !this.state.adminPasscodeSalt) {
      throw new Error('Admin passcode is not set up yet.');
    }

    if (!verifyPassword(passcode, this.state.adminPasscodeSalt, this.state.adminPasscodeHash)) {
      throw new Error('Invalid admin passcode.');
    }
    return { token: this.issueAdminSession() };
  }

  private issueAdminSession(): string {
    const token = `adm_${crypto.randomBytes(32).toString('hex')}`;
    const now = Date.now();
    adminSessions.set(token, {
      token,
      createdAt: now,
      expiresAt: now + ADMIN_SESSION_TTL_MS,
    });
    return token;
  }

  public verifyAdminToken(token: string | undefined): boolean {
    if (!token) return false;
    const session = adminSessions.get(token);
    if (!session) return false;
    if (session.expiresAt < Date.now()) {
      adminSessions.delete(token);
      return false;
    }
    return true;
  }

  public revokeAdminToken(token: string | undefined): void {
    if (token) adminSessions.delete(token);
  }

  public listAllTeardownsForAdmin(): {
    teardowns: Array<TeardownRecord & { app: AppRecord }>;
    catalogApps: AppRecord[];
  } {
    const appMap = new Map(this.state.apps.map((a) => [a.id, a]));
    const teardowns = this.state.teardowns
      .map((td) => {
        const app = appMap.get(td.appId);
        if (!app) return null;
        return {
          ...td,
          screenshots: td.screenshots.length ? td.screenshots : app.screenshots,
          app,
        };
      })
      .filter((item): item is TeardownRecord & { app: AppRecord } => item !== null)
      .sort((a, b) => {
        // Show drafts at top so admins see review queue first, then newest
        if (a.status !== b.status) return a.status === 'draft' ? -1 : 1;
        return (b.aiGeneratedAt ?? b.publishedAt).localeCompare(a.aiGeneratedAt ?? a.publishedAt);
      });

    return {
      teardowns,
      catalogApps: [...this.state.apps],
    };
  }

  public getTeardownForAdminById(id: string): (TeardownRecord & { app: AppRecord }) | null {
    const td = this.state.teardowns.find((t) => t.id === id);
    if (!td) return null;
    const app = this.state.apps.find((a) => a.id === td.appId);
    if (!app) return null;
    return {
      ...td,
      screenshots: td.screenshots.length ? td.screenshots : app.screenshots,
      app,
    };
  }

  public updateTeardownByAdmin(
    id: string,
    patch: {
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
    },
  ): (TeardownRecord & { app: AppRecord }) | null {
    const td = this.state.teardowns.find((t) => t.id === id);
    if (!td) return null;
    const app = this.state.apps.find((a) => a.id === td.appId);
    if (!app) return null;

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
      const cleanShots = patch.screenshots
        .map((u) => String(u).trim())
        .filter((u) => isSafeHttpUrl(u))
        .slice(0, 8);
      td.screenshots = cleanShots;
      app.screenshots = cleanShots;
    }
    if (typeof patch.markdownContent === 'string' && patch.markdownContent.trim().length >= 20) {
      td.markdownContent = patch.markdownContent.trim().slice(0, 40_000);
    }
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

    this.syncAppTeardownFlags();
    this.save();
    return { ...td, app };
  }

  public refreshTeardownScreenshots(
    id: string,
    screenshots: string[],
    iconUrl?: string,
  ): (TeardownRecord & { app: AppRecord }) | null {
    const td = this.state.teardowns.find((t) => t.id === id);
    if (!td) return null;
    const app = this.state.apps.find((a) => a.id === td.appId);
    if (!app) return null;

    const clean = screenshots.filter((u) => isSafeHttpUrl(u)).slice(0, 8);
    if (clean.length > 0) {
      td.screenshots = clean;
      app.screenshots = clean;
    }
    if (iconUrl && isSafeHttpUrl(iconUrl)) {
      app.iconUrl = iconUrl;
    }
    this.save();
    return { ...td, app };
  }

  public deleteTeardownByAdmin(id: string): boolean {
    const idx = this.state.teardowns.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    this.state.teardowns.splice(idx, 1);
    this.syncAppTeardownFlags();
    this.save();
    return true;
  }

  public getGithubTools(): { tools: GithubTool[]; lastSyncedAt: string } {
    return {
      tools: [...this.state.githubTools].sort(
        (a, b) => b.recentStarGrowth - a.recentStarGrowth || b.stars - a.stars,
      ),
      lastSyncedAt: this.state.lastGithubSyncAt,
    };
  }

  public upsertGithubTools(incoming: GithubTool[]): void {
    const byName = new Map(
      this.state.githubTools.map((t) => [t.repoFullName.toLowerCase(), t]),
    );
    for (const tool of incoming) {
      const key = tool.repoFullName.toLowerCase();
      const prev = byName.get(key);
      if (prev) {
        byName.set(key, {
          ...prev,
          stars: tool.stars,
          description: tool.description || prev.description,
          lastSyncedAt: tool.lastSyncedAt,
        });
      } else {
        byName.set(key, tool);
      }
    }
    this.state.githubTools = Array.from(byName.values());
    this.state.lastGithubSyncAt = new Date().toISOString();
    this.save();
  }

  // Auth & Sessions
  public registerUser(emailRaw: string, password: string, nameRaw: string): {
    user: AuthUser;
    token: string;
  } {
    const email = emailRaw.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    const existing = this.state.users.find((u) => u.email === email);
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in.');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const name = nameRaw.trim() || email.split('@')[0];
    const handle = `@${name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'indiedev'}`;
    const user: StoredUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      email,
      name,
      handle,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      createdAt: new Date().toISOString(),
    };

    this.state.users.push(user);
    this.save();
    const token = this.issueSession(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name, handle: user.handle },
      token,
    };
  }

  public loginUser(emailRaw: string, password: string): {
    user: AuthUser;
    token: string;
  } {
    const email = emailRaw.trim().toLowerCase();
    const user = this.state.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }
    const token = this.issueSession(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name, handle: user.handle },
      token,
    };
  }

  private issueSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    sessions.set(token, {
      token,
      userId,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  public getUserByToken(token: string | undefined): AuthUser | null {
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < Date.now()) {
      sessions.delete(token);
      return null;
    }
    const user = this.state.users.find((u) => u.id === session.userId);
    if (!user) return null;
    return { id: user.id, email: user.email, name: user.name, handle: user.handle };
  }

  public revokeSession(token: string | undefined): void {
    if (token) sessions.delete(token);
  }

  public getUserVote(userId: string, teardownId: string): VoteType | null {
    return this.state.userVotes[userId]?.[teardownId] ?? null;
  }

  private ensureTeardownRecord(teardownId: string): TeardownRecord | null {
    const existing = this.state.teardowns.find((t) => t.id === teardownId);
    if (existing) return existing;
    if (teardownId.startsWith('td_')) {
      const appId = teardownId.slice(3);
      const app = this.state.apps.find((a) => a.id === appId);
      if (app) {
        const rankings = this.state.rankings.filter((r) => r.appId === app.id);
        const synthesized = synthesizeDetailedTeardown(app, rankings);
        this.state.teardowns.push(synthesized);
        return synthesized;
      }
    }
    return null;
  }

  public castVote(
    userId: string,
    teardownId: string,
    voteType: VoteType,
  ): {
    teardown: TeardownRecord;
    userVote: VoteType;
  } {
    const teardown = this.ensureTeardownRecord(teardownId);
    if (!teardown) throw new Error('Teardown not found.');

    const userMap = (this.state.userVotes[userId] ??= {});
    const prevVote = userMap[teardownId];

    if (prevVote === voteType) {
      return { teardown, userVote: voteType };
    }

    // Decrement old vote if changing
    if (prevVote === 'worth_building') teardown.voteWorthBuilding = Math.max(0, teardown.voteWorthBuilding - 1);
    if (prevVote === 'too_crowded') teardown.voteTooCrowded = Math.max(0, teardown.voteTooCrowded - 1);
    if (prevVote === 'building_now') teardown.voteBuildingNow = Math.max(0, teardown.voteBuildingNow - 1);

    // Increment new vote
    if (voteType === 'worth_building') teardown.voteWorthBuilding += 1;
    if (voteType === 'too_crowded') teardown.voteTooCrowded += 1;
    if (voteType === 'building_now') teardown.voteBuildingNow += 1;

    userMap[teardownId] = voteType;
    this.save();
    return { teardown, userVote: voteType };
  }

  public addComment(
    user: AuthUser,
    teardownId: string,
    bodyRaw: string,
  ): TeardownComment {
    const teardown = this.ensureTeardownRecord(teardownId);
    if (!teardown) throw new Error('Teardown not found.');

    const body = bodyRaw.trim();
    if (body.length < 3 || body.length > 1000) {
      throw new Error('Comment must be between 3 and 1000 characters.');
    }

    const comment: TeardownComment = {
      id: `cmt_${crypto.randomBytes(6).toString('hex')}`,
      teardownId,
      authorName: user.name,
      authorHandle: user.handle,
      body,
      createdAt: new Date().toISOString(),
    };
    this.state.comments.unshift(comment);
    this.save();
    return comment;
  }

  public upsertNewsletter(
    emailRaw: string,
    focusCountries: CountryCode[],
    onlyLocalFirstApps: boolean,
  ): NewsletterPreference {
    const email = emailRaw.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    const pref: NewsletterPreference = {
      email,
      focusCountries: focusCountries.length ? focusCountries : ['us', 'jp'],
      onlyLocalFirstApps,
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    this.state.subscriptions[email] = pref;
    this.save();
    return pref;
  }

  public getNewsletterCount(): number {
    return Object.values(this.state.subscriptions).filter((s) => s.isActive).length + 412;
  }

  public getAppByStoreId(storeId: string): AppRecord | undefined {
    return this.state.apps.find((a) => a.storeId === storeId);
  }
}

export const radarStore = new RadarStore();
