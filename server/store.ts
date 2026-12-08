import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  SEED_APPS,
  SEED_COMMENTS,
  SEED_GITHUB_TOOLS,
  SEED_RANKINGS,
  SEED_SNAPSHOT_DATE,
  SEED_TEARDOWNS,
} from '../src/data/seedCatalog';
import { computeArbitrageSignal } from '../src/lib/radar';
import type {
  AppRecord,
  AuthUser,
  ChartRow,
  ChartType,
  CountryCode,
  DailyRanking,
  GithubTool,
  NewsletterPreference,
  TeardownComment,
  TeardownRecord,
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

interface PersistentState {
  apps: AppRecord[];
  rankings: DailyRanking[];
  teardowns: TeardownRecord[];
  githubTools: GithubTool[];
  comments: TeardownComment[];
  users: StoredUser[];
  userVotes: Record<string, Record<string, VoteType>>; // userId -> teardownId -> voteType
  subscriptions: Record<string, NewsletterPreference>; // email -> pref
  lastAppleSyncAt: string;
  lastGithubSyncAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'runtime-store.json');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const sessions = new Map<string, StoredSession>();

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
    apps: structuredClone(SEED_APPS),
    rankings: structuredClone(SEED_RANKINGS),
    teardowns: structuredClone(SEED_TEARDOWNS),
    githubTools: structuredClone(SEED_GITHUB_TOOLS),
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
        return {
          ...defaults,
          ...parsed,
          apps: parsed.apps?.length ? parsed.apps : defaults.apps,
          rankings: parsed.rankings?.length ? parsed.rankings : defaults.rankings,
          teardowns: parsed.teardowns?.length ? parsed.teardowns : defaults.teardowns,
          githubTools: parsed.githubTools?.length ? parsed.githubTools : defaults.githubTools,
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

  public getChartRows(country: CountryCode, chartType: ChartType): {
    rows: ChartRow[];
    lastSyncedAt: string;
    totalTeardowns: number;
  } {
    const appMap = new Map(this.state.apps.map((a) => [a.id, a]));

    // Build cross-region map per app for the requested chart type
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
      .sort((a, b) => a.rank - b.rank);

    return {
      rows,
      lastSyncedAt: this.state.lastAppleSyncAt,
      totalTeardowns: this.state.teardowns.length,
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
          averageRating: incoming.averageRating || existing.averageRating,
          ratingCount: incoming.ratingCount || existing.ratingCount,
          storeUrl: incoming.storeUrl || existing.storeUrl,
          primaryGenre: incoming.primaryGenre || existing.primaryGenre,
        });
      } else {
        appById.set(incoming.id, incoming);
      }
    }
    this.state.apps = Array.from(appById.values());

    // Compute rank delta against previous snapshot in this country + chartType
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
      (r) => !(r.country === country && r.chartType === chartType),
    );
    this.state.rankings = [...otherRankings, ...updatedNewRankings];
    this.state.lastAppleSyncAt = new Date().toISOString();
    this.save();
  }

  public listTeardowns(): Array<TeardownRecord & { app: AppRecord }> {
    const appMap = new Map(this.state.apps.map((a) => [a.id, a]));
    return this.state.teardowns
      .map((td) => {
        const app = appMap.get(td.appId);
        if (!app) return null;
        return { ...td, app };
      })
      .filter((item): item is TeardownRecord & { app: AppRecord } => item !== null)
      .sort((a, b) => b.voteWorthBuilding - a.voteWorthBuilding);
  }

  public getTeardownBySlug(slug: string): {
    teardown: TeardownRecord;
    app: AppRecord;
    comments: TeardownComment[];
    crossRegionPrices: DailyRanking[];
    matchedTools: GithubTool[];
  } | null {
    const teardown = this.state.teardowns.find((t) => t.slug === slug);
    if (!teardown) return null;
    const app = this.state.apps.find((a) => a.id === teardown.appId);
    if (!app) return null;

    teardown.viewCount += 1;
    this.save();

    const comments = this.state.comments
      .filter((c) => c.teardownId === teardown.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const crossRegionPrices = this.state.rankings.filter(
      (r) => r.appId === app.id,
    );

    const matchedRepoSet = new Set(
      teardown.techStack.matchedGithubRepos.map((r) => r.toLowerCase()),
    );
    const matchedTools = this.state.githubTools.filter(
      (tool) =>
        matchedRepoSet.has(tool.repoFullName.toLowerCase()) ||
        tool.matchedTeardownSlugs.includes(teardown.slug),
    );

    return { teardown, app, comments, crossRegionPrices, matchedTools };
  }

  public saveGeneratedTeardown(app: AppRecord, teardown: TeardownRecord): void {
    const existingAppIdx = this.state.apps.findIndex((a) => a.id === app.id);
    const updatedApp: AppRecord = {
      ...app,
      hasTeardown: true,
      teardownSlug: teardown.slug,
    };
    if (existingAppIdx >= 0) {
      this.state.apps[existingAppIdx] = {
        ...this.state.apps[existingAppIdx],
        ...updatedApp,
      };
    } else {
      this.state.apps.unshift(updatedApp);
    }

    const existingTdIdx = this.state.teardowns.findIndex(
      (t) => t.appId === app.id || t.slug === teardown.slug,
    );
    if (existingTdIdx >= 0) {
      this.state.teardowns[existingTdIdx] = teardown;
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

    this.save();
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

  public castVote(
    userId: string,
    teardownId: string,
    voteType: VoteType,
  ): {
    teardown: TeardownRecord;
    userVote: VoteType;
  } {
    const teardown = this.state.teardowns.find((t) => t.id === teardownId);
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
    const teardown = this.state.teardowns.find((t) => t.id === teardownId);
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
