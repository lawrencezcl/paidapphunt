import { Pause, Play, RefreshCw, RotateCcw } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AppDetailDialog } from './components/AppDetailDialog';
import { CommandPalette } from './components/CommandPalette';
import { GlobeCanvas } from './components/GlobeCanvas';
import { NewsletterBox } from './components/NewsletterBox';
import { OpportunityRadar } from './components/OpportunityRadar';
import { RegionPanel } from './components/RegionPanel';
import { SyncStatusDialog } from './components/SyncStatusDialog';
import { TopBar } from './components/TopBar';
import { useSaved } from './hooks/useSaved';
import { computeMarketMetrics } from './lib/analytics';
import { submitEnabled } from './lib/monetize';
import { createSavedSnapshotMeta, type SavedSnapshotMeta } from './lib/opportunities';

const DirectoryView = lazy(() =>
  import('./components/DirectoryView').then((m) => ({ default: m.DirectoryView })),
);
const TeardownsView = lazy(() =>
  import('./components/TeardownsView').then((m) => ({ default: m.TeardownsView })),
);
const SearchView = lazy(() =>
  import('./components/SearchView').then((m) => ({ default: m.SearchView })),
);
const SavedView = lazy(() =>
  import('./components/SavedView').then((m) => ({ default: m.SavedView })),
);
const SubmitPage = lazy(() => import('./pages/SubmitPage'));
import {
  CHANNEL_OPTIONS,
  COPY,
  GENRE_OPTIONS,
  LENS_OPTIONS,
  REGION_OPTIONS,
} from './lib/i18n';
import { refreshMarketLiveFromApple } from './lib/liveRefresh';
import type {
  ActiveTab,
  AppMeta,
  ChartChannel,
  GenreKey,
  GlobalSnapshot,
  HeatLens,
  Locale,
  RegionCode,
  SyncHistoryEntry,
  TagsPayload,
  TeardownIndexItem,
} from './types';

function readInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem('paidapphunt_locale');
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')
    ? 'zh'
    : 'en';
}

function getEffectiveIsDark(): boolean {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = meta?.content ?? 'light dark';
  if (content === 'dark') return true;
  if (content === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const QUICK_MARKETS = ['us', 'ch', 'se', 'de', 'gb', 'jp', 'kr', 'cn', 'tw', 'hk', 'sg', 'au', 'br', 'ae', 'za'];

interface ParsedRoute {
  tab: ActiveTab;
  teardownSlug: string | null;
  searchQuery: string;
  searchTag: string;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseRouteFromLocation(pathname: string, search: string): ParsedRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  if (submitEnabled() && cleanPath === '/submit') {
    return { tab: 'submit', teardownSlug: null, searchQuery: '', searchTag: '' };
  }
  if (cleanPath === '/saved') {
    return { tab: 'saved', teardownSlug: null, searchQuery: '', searchTag: '' };
  }
  if (cleanPath === '/teardown') {
    return { tab: 'teardowns', teardownSlug: null, searchQuery: '', searchTag: '' };
  }
  if (cleanPath.startsWith('/teardown/')) {
    const slug = safeDecode(cleanPath.slice('/teardown/'.length).split('/')[0] || '');
    return { tab: 'teardowns', teardownSlug: slug || null, searchQuery: '', searchTag: '' };
  }
  if (cleanPath === '/search') {
    const params = new URLSearchParams(search);
    return {
      tab: 'search',
      teardownSlug: null,
      searchQuery: params.get('q') ?? '',
      searchTag: params.get('tag') ?? '',
    };
  }
  return { tab: 'globe', teardownSlug: null, searchQuery: '', searchTag: '' };
}

function readInitialRoute(): ParsedRoute {
  if (typeof window === 'undefined') {
    return { tab: 'globe', teardownSlug: null, searchQuery: '', searchTag: '' };
  }
  return parseRouteFromLocation(window.location.pathname, window.location.search);
}

function buildSearchPath(query: string, tag: string): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (tag.trim()) params.set('tag', tag.trim());
  const qs = params.toString();
  return qs ? `/search?${qs}` : '/search';
}

export default function App() {
  const [initialRoute] = useState<ParsedRoute>(() => readInitialRoute());
  const [snapshot, setSnapshot] = useState<GlobalSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [locale, setLocale] = useState<Locale>(() => readInitialLocale());
  const [isDark, setIsDark] = useState<boolean>(() => getEffectiveIsDark());

  // Lazy non-blocking secondary datasets
  const [teardownsIndex, setTeardownsIndex] = useState<TeardownIndexItem[]>([]);
  const [teardownsLoading, setTeardownsLoading] = useState<boolean>(true);
  const [activeTeardownSlug, setActiveTeardownSlug] = useState<string | null>(initialRoute.teardownSlug);
  const [tagsPayload, setTagsPayload] = useState<TagsPayload | null>(null);
  const [trueNewIds, setTrueNewIds] = useState<ReadonlySet<string> | null>(null);

  // Full-site search route state
  const [searchQuery, setSearchQuery] = useState<string>(initialRoute.searchQuery);
  const [searchTag, setSearchTag] = useState<string>(initialRoute.searchTag);
  const [searchNonce, setSearchNonce] = useState<number>(0);

  // Globe & chart control state
  const [selectedCountry, setSelectedCountry] = useState<string>('jp');
  const [regionFilter, setRegionFilter] = useState<RegionCode>('all');
  const [channel, setChannel] = useState<ChartChannel>('paid');
  const [genre, setGenre] = useState<GenreKey>('6007');
  const [lens, setLens] = useState<HeatLens>('price');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);

  // Directory cross-filter
  const [dirCountry, setDirCountry] = useState<string>('all');

  // Overlays
  const [detailApp, setDetailApp] = useState<{ app: AppMeta; countryKey: string | null } | null>(null);
  const [cmdOpen, setCmdOpen] = useState<boolean>(false);
  const [syncOpen, setSyncOpen] = useState<boolean>(false);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEntry[]>([]);
  const [liveUpdatedLabel, setLiveUpdatedLabel] = useState<string | null>(null);

  const {
    savedIds,
    savedSet,
    savedCount,
    savedMetaMap,
    isSaved,
    toggleSaved,
    hydrateMissingMeta,
    clearSaved,
  } = useSaved();
  const t = COPY[locale];

  // Hydrate missing snapshot metadata for legacy string[] localStorage bookmarks once snapshot arrives
  useEffect(() => {
    if (!snapshot || savedIds.length === 0) return;
    const missing: Record<string, SavedSnapshotMeta> = {};
    for (const id of savedIds) {
      if (!savedMetaMap[id] && snapshot.apps[id]) {
        const meta = createSavedSnapshotMeta(snapshot, id);
        if (meta) missing[id] = meta;
      }
    }
    if (Object.keys(missing).length > 0) hydrateMissingMeta(missing);
  }, [snapshot, savedIds, savedMetaMap, hydrateMissingMeta]);

  const handleToggleSave = useCallback(
    (id: string) => {
      const meta = snapshot ? createSavedSnapshotMeta(snapshot, id) : null;
      toggleSaved(id, meta);
    },
    [snapshot, toggleSaved],
  );

  const loadSyncHistory = useCallback(async () => {
    try {
      const res = await fetch('/data/sync-history.json', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json)) setSyncHistory(json as SyncHistoryEntry[]);
    } catch {
      // Optional enhancement
    }
  }, []);

  const loadSnapshot = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch('/data/global-charts.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as GlobalSnapshot;
      setSnapshot(json);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Network error');
    }
  }, []);

  const loadTeardownsIndex = useCallback(async () => {
    setTeardownsLoading(true);
    try {
      const res = await fetch('/data/teardowns-index.json');
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json)) setTeardownsIndex(json as TeardownIndexItem[]);
    } catch {
      // Optional static enhancement — never block the globe
    } finally {
      setTeardownsLoading(false);
    }
  }, []);

  const loadTags = useCallback(async () => {
    try {
      const res = await fetch('/data/tags.json');
      if (!res.ok) return;
      const json = (await res.json()) as TagsPayload;
      if (json && Array.isArray(json.tags) && json.appTags) {
        setTagsPayload(json);
      }
    } catch {
      // Optional static enhancement — never block the globe
    }
  }, []);

  const loadDiffSummary = useCallback(async () => {
    try {
      const res = await fetch('/data/diff-summary.json');
      if (!res.ok) return;
      const json = (await res.json()) as { trueNewIds?: string[] };
      if (Array.isArray(json?.trueNewIds)) {
        setTrueNewIds(new Set(json.trueNewIds.map(String)));
      }
    } catch {
      // Optional static enhancement
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    loadSyncHistory();
    loadTeardownsIndex();
    loadTags();
    loadDiffSummary();
  }, [loadSnapshot, loadSyncHistory, loadTeardownsIndex, loadTags, loadDiffSummary]);

  const handleCheckLatestSnapshot = useCallback(async (): Promise<'updated' | 'same' | 'error'> => {
    try {
      const res = await fetch('/data/global-charts.json', { cache: 'no-store' });
      if (!res.ok) return 'error';
      const next = (await res.json()) as GlobalSnapshot;
      const prevAt = snapshot?.fetchedAt ?? '';
      setSnapshot(next);
      await loadSyncHistory();
      if (next.fetchedAt && next.fetchedAt !== prevAt) {
        setLiveUpdatedLabel(null);
        return 'updated';
      }
      return 'same';
    } catch {
      return 'error';
    }
  }, [snapshot?.fetchedAt, loadSyncHistory]);

  const handleLiveRefreshCountry = useCallback(
    async (countryKey: string): Promise<boolean> => {
      if (!snapshot) return false;
      try {
        const updated = await refreshMarketLiveFromApple(snapshot, countryKey, channel, genre);
        if (!updated) return false;
        setSnapshot(updated);
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        setLiveUpdatedLabel(`${t.syncLiveBadge} · ${countryKey.toUpperCase()} ${hh}:${mm}`);
        return true;
      } catch {
        return false;
      }
    },
    [snapshot, channel, genre, t.syncLiveBadge],
  );

  // Persist locale
  useEffect(() => {
    try {
      window.localStorage.setItem('paidapphunt_locale', locale);
    } catch {
      // ignore
    }
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }, [locale]);

  // Keep the address bar in sync with shareable routes (/, /teardown/, /teardown/<slug>/, /search, /submit).
  const pushUrlIfChanged = useCallback((target: string) => {
    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== target) {
      window.history.pushState({}, '', target);
    }
  }, []);

  const selectTab = useCallback(
    (tab: ActiveTab) => {
      setActiveTab(tab);
      if (tab === 'submit') {
        pushUrlIfChanged('/submit');
      } else if (tab === 'saved') {
        pushUrlIfChanged('/saved');
      } else if (tab === 'teardowns') {
        setActiveTeardownSlug(null);
        pushUrlIfChanged('/teardown/');
      } else if (tab === 'search') {
        pushUrlIfChanged(buildSearchPath(searchQuery, searchTag));
      } else {
        pushUrlIfChanged('/');
      }
    },
    [pushUrlIfChanged, searchQuery, searchTag],
  );

  const openTeardown = useCallback(
    (slug: string | null) => {
      setActiveTeardownSlug(slug);
      setActiveTab('teardowns');
      pushUrlIfChanged(slug ? `/teardown/${encodeURIComponent(slug)}/` : '/teardown/');
    },
    [pushUrlIfChanged],
  );

  const openSearch = useCallback(
    (query = '', tag = '') => {
      setSearchQuery(query);
      setSearchTag(tag);
      setSearchNonce((n) => n + 1);
      setActiveTab('search');
      pushUrlIfChanged(buildSearchPath(query, tag));
    },
    [pushUrlIfChanged],
  );

  useEffect(() => {
    const onPopState = () => {
      const route = parseRouteFromLocation(window.location.pathname, window.location.search);
      setActiveTeardownSlug(route.teardownSlug);
      if (route.tab === 'search') {
        setSearchQuery(route.searchQuery);
        setSearchTag(route.searchTag);
        setSearchNonce((n) => n + 1);
      }
      setActiveTab((prev) => {
        if (route.tab !== 'globe') return route.tab;
        return prev === 'submit' || prev === 'teardowns' || prev === 'search' ? 'globe' : prev;
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Follow OS scheme & cross-tab storage changes (per Modern Web Guidance dark-mode-toggle)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => setIsDark(getEffectiveIsDark());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'color-scheme') return;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (meta) {
        meta.content = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'light dark';
      }
      setIsDark(getEffectiveIsDark());
    };
    mq.addEventListener('change', onMq);
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleToggleTheme = () => {
    const osDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const nextDark = !getEffectiveIsDark();
    const target: 'light' | 'dark' = nextDark ? 'dark' : 'light';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    try {
      if (nextDark === osDark) {
        window.localStorage.removeItem('color-scheme');
        if (meta) meta.content = 'light dark';
      } else {
        window.localStorage.setItem('color-scheme', target);
        if (meta) meta.content = target;
      }
    } catch {
      if (meta) meta.content = target;
    }
    setIsDark(nextDark);
  };

  // Global ⌘K / Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const metricsMap = useMemo(() => {
    if (!snapshot) return null;
    return computeMarketMetrics(snapshot, channel, genre, lens);
  }, [snapshot, channel, genre, lens]);

  const activeMetric = metricsMap?.get(selectedCountry) ?? metricsMap?.values().next().value ?? null;

  const topPriceSummary = useMemo(() => {
    if (!metricsMap) return [];
    return [...metricsMap.entries()]
      .filter(([, mm]) => !mm.isFallback && mm.avgUsd > 0)
      .sort((a, b) => b[1].avgUsd - a[1].avgUsd)
      .slice(0, 3)
      .map(([k, mm]) => ({ key: k, code: mm.market.code, avgUsd: mm.avgUsd }));
  }, [metricsMap]);

  const teardownSlugByAppId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of teardownsIndex) {
      if (item.appId && !map.has(item.appId)) map.set(item.appId, item.slug);
    }
    return map;
  }, [teardownsIndex]);

  if (loadError) {
    return (
      <div className="app-backdrop flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-lg font-bold">{t.loadingError}</h1>
        <p className="text-xs font-mono-num opacity-70">{loadError}</p>
        <button
          type="button"
          onClick={loadSnapshot}
          className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          {t.retry}
        </button>
      </div>
    );
  }

  if (!snapshot || !metricsMap || !activeMetric) {
    return (
      <div className="app-backdrop min-h-screen flex flex-col">
        <div
          className="h-14 border-b px-5 flex items-center justify-between"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            PaidAppHunt
          </span>
          <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {t.loadingTitle}
          </span>
        </div>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-3 space-y-3">
            <h1 className="text-2xl font-bold tracking-tight leading-snug" style={{ color: 'var(--fg)' }}>
              {t.heroTitle}
            </h1>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              {t.heroSubtitle}
            </p>
            <div className="h-4 w-48 rounded animate-pulse" style={{ background: 'var(--surface-muted)' }} />
            <div className="h-8 w-full rounded-xl animate-pulse" style={{ background: 'var(--surface-muted)' }} />
          </div>
          <div className="lg:col-span-5 flex items-center justify-center py-10">
            <div
              className="h-72 w-72 sm:h-96 sm:w-96 rounded-full border animate-pulse"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            />
          </div>
          <div
            className="lg:col-span-4 rounded-2xl border p-5 space-y-3"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
          >
            <div className="h-6 w-2/3 rounded animate-pulse" style={{ background: 'var(--surface-muted)' }} />
            <div className="grid grid-cols-3 gap-2">
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--surface-muted)' }} />
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--surface-muted)' }} />
              <div className="h-14 rounded-xl animate-pulse" style={{ background: 'var(--surface-muted)' }} />
            </div>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl animate-pulse" style={{ background: 'var(--surface-muted)' }} />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  const legendLow =
    lens === 'rating' ? t.legendLowRating : lens === 'reach' || lens === 'arcs' ? t.legendReachLow : t.legendLowPrice;
  const legendHigh =
    lens === 'rating' ? t.legendLowRatingHot : lens === 'reach' || lens === 'arcs' ? t.legendReachHigh : t.legendHighPrice;

  return (
    <div className="app-backdrop min-h-screen flex flex-col">
      <TopBar
        activeTab={activeTab}
        locale={locale}
        isDark={isDark}
        savedCount={savedCount}
        countryCount={snapshot.countryCount}
        fetchedDate={snapshot.fetchedDate}
        onSelectTab={selectTab}
        onToggleLocale={() => setLocale((prev) => (prev === 'zh' ? 'en' : 'zh'))}
        onToggleTheme={handleToggleTheme}
        onOpenSearch={() => setCmdOpen(true)}
        onOpenSync={() => setSyncOpen(true)}
      />

      <main className="flex-1">
        {activeTab === 'globe' ? (
          <>
          <div className="relative flex flex-col lg:block lg:h-[calc(100dvh-56px)] lg:overflow-hidden overflow-x-clip">
            {/* Compact Mobile Header Block (sits cleanly ABOVE globe canvas so the sphere is unobstructed) */}
            <div className="lg:hidden px-4 pt-3 pb-2 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <h1 className="text-lg font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
                    {t.heroTitle}
                  </h1>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {t.heroSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-mono-num whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--good) 35%, transparent)',
                    background: 'color-mix(in srgb, var(--good) 10%, transparent)',
                    color: 'var(--good)',
                  }}
                >
                  <RefreshCw className="h-3 w-3" />
                  {t.syncPillShort}
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {REGION_OPTIONS.map((r) => {
                  const active = regionFilter === r.key;
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => setRegionFilter(r.key)}
                      className="rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                        background: active ? 'var(--accent)' : 'var(--surface)',
                        color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
                      }}
                    >
                      {locale === 'zh' ? r.zh : r.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full-viewport Interactive Natural Earth 3D Globe */}
            <div className="relative h-[380px] sm:h-[440px] lg:h-full w-full">
              <GlobeCanvas
                snapshot={snapshot}
                metrics={metricsMap}
                selectedKey={selectedCountry}
                regionFilter={regionFilter}
                lens={lens}
                locale={locale}
                isDark={isDark}
                autoSpin={autoSpin}
                resetSignal={resetSignal}
                onSelectCountry={(cc) => {
                  setSelectedCountry(cc);
                }}
              />

              {/* Desktop Left Floating Quiet Editorial HUD */}
              <div className="hidden lg:block pointer-events-none absolute top-6 left-6 z-20 max-w-[270px] space-y-3">
                <div className="space-y-1">
                  <h1
                    className="text-2xl font-bold tracking-tight leading-snug"
                    style={{ color: 'var(--fg)' }}
                  >
                    {t.heroTitle}
                  </h1>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {t.heroSubtitle}
                  </p>
                </div>

                {/* Compact Heat Gradient Legend (single-line labels) */}
                <div className="space-y-1">
                  <div
                    className="h-1.5 w-52 rounded-full"
                    style={{
                      background:
                        'linear-gradient(90deg, var(--cool) 0%, var(--accent) 55%, var(--hot) 100%)',
                    }}
                  />
                  <div
                    className="flex w-52 justify-between gap-2 text-[11px] font-mono-num whitespace-nowrap"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    <span>{legendLow}</span>
                    <span>{legendHigh}</span>
                  </div>
                </div>

                {/* Continent Quick Filter */}
                <div className="pointer-events-auto flex flex-wrap gap-1">
                  {REGION_OPTIONS.map((r) => {
                    const active = regionFilter === r.key;
                    return (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => setRegionFilter(r.key)}
                        className="rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--accent)' : 'var(--border)',
                          background: active ? 'var(--accent)' : 'var(--surface)',
                          color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
                        }}
                      >
                        {locale === 'zh' ? r.zh : r.en}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Jump Hot Markets */}
                <div className="pointer-events-auto flex flex-wrap gap-1">
                  {QUICK_MARKETS.map((cc) => {
                    const active = selectedCountry === cc;
                    return (
                      <button
                        key={cc}
                        type="button"
                        onClick={() => setSelectedCountry(cc)}
                        className="rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold transition-colors cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--fg)' : 'var(--border)',
                          background: active ? 'var(--fg)' : 'var(--surface)',
                          color: active ? 'var(--bg)' : 'var(--fg-muted)',
                        }}
                      >
                        {cc.toUpperCase()}
                      </button>
                    );
                  })}
                </div>

                {/* Live Top 3 High-ARPU Insight (neatly wrapped inside left rail) */}
                {topPriceSummary.length > 0 && channel !== 'free' && (
                  <div className="text-[11px] font-mono-num leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    <div>{locale === 'zh' ? '今日高均价 TOP3' : 'Top avg price today'}</div>
                    <div style={{ color: 'var(--fg)' }}>
                      {topPriceSummary.map((x) => `${x.code} $${x.avgUsd.toFixed(1)}`).join(' · ')}
                    </div>
                  </div>
                )}

                {/* Globe Utility Controls */}
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setAutoSpin((s) => !s)}
                    className="glass-panel inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {autoSpin ? <Pause className="h-3 w-3 shrink-0" /> : <Play className="h-3 w-3 shrink-0" />}
                    {autoSpin ? t.spinPause : t.spinResume}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRegionFilter('all');
                      setResetSignal((n) => n + 1);
                    }}
                    className="glass-panel inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" />
                    {t.resetView}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncOpen(true)}
                    className="glass-panel inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                    style={{ color: 'var(--good)' }}
                  >
                    <RefreshCw className="h-3 w-3 shrink-0" />
                    {t.syncPillShort}
                  </button>
                </div>
              </div>

              {/* Bottom Floating Precision Dock: Channel + Category + Lens */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 w-[calc(100%-24px)] max-w-fit">
                {/* Payment / Chart Type */}
                <div className="glass-panel flex items-center gap-0.5 rounded-xl p-1 overflow-x-auto no-scrollbar whitespace-nowrap">
                  {CHANNEL_OPTIONS.map((opt) => {
                    const active = channel === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setChannel(opt.key)}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                        style={{
                          background: active ? 'var(--fg)' : 'transparent',
                          color: active ? 'var(--bg)' : 'var(--fg-muted)',
                        }}
                      >
                        {locale === 'zh' ? opt.zh : opt.en}
                      </button>
                    );
                  })}
                </div>

                {/* Canonical Category Select */}
                <select
                  value={genre}
                  disabled={channel === 'free'}
                  onChange={(e) => setGenre(e.target.value as GenreKey)}
                  aria-label="Category"
                  className="glass-panel rounded-xl px-2.5 py-2 text-xs font-medium outline-none cursor-pointer"
                  style={{ color: 'var(--fg)' }}
                >
                  {GENRE_OPTIONS.map((g) => (
                    <option key={g.key} value={g.key} style={{ background: 'var(--surface-solid)', color: 'var(--fg)' }}>
                      {locale === 'zh' ? g.zh : g.en}
                      {g.tier1Only ? ' (14)' : ''}
                    </option>
                  ))}
                </select>

                {/* Heat Lens Switcher */}
                <div className="glass-panel hidden md:flex items-center gap-0.5 rounded-xl p-1 whitespace-nowrap">
                  {LENS_OPTIONS.map((opt) => {
                    const active = lens === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setLens(opt.key)}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                        style={{
                          background: active ? 'color-mix(in srgb, var(--accent) 20%, transparent)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--fg-muted)',
                        }}
                      >
                        {locale === 'zh' ? opt.zh : opt.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Floating Big-Screen Region Card with TOP 10 Official App Icons */}
            <div className="relative z-20 mx-3 mb-6 lg:m-0 lg:absolute lg:top-5 lg:right-5 lg:w-[392px] lg:max-h-[calc(100dvh-96px)] lg:overflow-y-auto no-scrollbar">
              <RegionPanel
                snapshot={snapshot}
                metric={activeMetric}
                locale={locale}
                onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
                onExploreMarket={(cc) => {
                  setDirCountry(cc);
                  selectTab('directory');
                }}
              />
            </div>
          </div>
          <OpportunityRadar
            snapshot={snapshot}
            tagsPayload={tagsPayload}
            teardownCount={teardownsIndex.length}
            trueNewIds={trueNewIds}
            locale={locale}
            savedSet={savedSet}
            onToggleSave={handleToggleSave}
            onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
          />
          </>
        ) : (
          <Suspense
            fallback={
              <div
                className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm"
                style={{ color: 'var(--fg-muted)' }}
              >
                {locale === 'zh' ? '正在加载模块…' : 'Loading view…'}
              </div>
            }
          >
            {activeTab === 'directory' ? (
              <DirectoryView
                snapshot={snapshot}
                locale={locale}
                channel={channel}
                genre={genre}
                countryFilter={dirCountry}
                savedSet={savedSet}
                tagsPayload={tagsPayload}
                onChangeChannel={setChannel}
                onChangeGenre={setGenre}
                onChangeCountry={setDirCountry}
                onToggleSave={handleToggleSave}
                onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
                onSelectTag={(tag) => openSearch('', tag)}
              />
            ) : activeTab === 'teardowns' ? (
              <TeardownsView
                items={teardownsIndex}
                loadingIndex={teardownsLoading}
                activeSlug={activeTeardownSlug}
                snapshot={snapshot}
                locale={locale}
                tagsPayload={tagsPayload}
                onSelectSlug={(slug) => openTeardown(slug)}
                onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
              />
            ) : activeTab === 'search' ? (
              <SearchView
                key={`search-${searchNonce}`}
                snapshot={snapshot}
                locale={locale}
                initialQuery={searchQuery}
                initialTag={searchTag}
                onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
                onPickCountry={(cc) => {
                  setSelectedCountry(cc);
                  selectTab('globe');
                }}
                onOpenTeardown={(slug) => openTeardown(slug)}
                onGoGlobe={() => selectTab('globe')}
              />
            ) : activeTab === 'submit' ? (
              <SubmitPage locale={locale} onBack={() => selectTab('globe')} />
            ) : (
              <SavedView
                snapshot={snapshot}
                savedIds={savedIds}
                savedMetaMap={savedMetaMap}
                tagsPayload={tagsPayload}
                locale={locale}
                onToggleSave={handleToggleSave}
                onClearSaved={clearSaved}
                onSelectApp={(app, cc) => setDetailApp({ app, countryKey: cc })}
                onGoGlobe={() => selectTab('globe')}
              />
            )}
          </Suspense>
        )}
      </main>

      <footer
        className="border-t px-4 py-7 sm:px-6 lg:px-8 text-xs"
        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
      >
        <div className="mx-auto max-w-[1440px] space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <NewsletterBox locale={locale} />
            <p className="text-[11px] font-mono-num lg:text-right" style={{ color: 'var(--fg-subtle)' }}>
              PaidAppHunt · {snapshot.fetchedDate} · {snapshot.countryCount} {locale === 'zh' ? '国快照' : 'markets'}
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4"
            style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
          >
            <a href="/teardown/" className="hover:underline" style={{ color: 'var(--fg)' }}>
              {locale === 'zh' ? '深度拆解' : 'Teardowns'}
            </a>
            <a href="/rankings/" className="hover:underline">
              {locale === 'zh' ? 'Top 500 榜单' : 'Top 500 Rankings'}
            </a>
            <a href="/rankings/us/" className="hover:underline">
              {locale === 'zh' ? '美国付费榜' : 'US Top 500'}
            </a>
            <a href="/daily/" className="hover:underline">
              {locale === 'zh' ? '每日榜单日报' : 'Daily Reports'}
            </a>
            <a href="/ppp/" className="hover:underline" style={{ color: 'var(--cool)' }}>
              {locale === 'zh' ? 'PPP 定价生成器' : 'PPP Calculator'}
            </a>
            <a href="/vs/" className="hover:underline">
              {locale === 'zh' ? '对比与替代品' : 'VS & Alternatives'}
            </a>
            <a href="/paywall/" className="hover:underline">
              {locale === 'zh' ? 'Paywall 索引' : 'Paywall Index'}
            </a>
            <a href="/category/" className="hover:underline">
              {locale === 'zh' ? '分类榜单' : 'Categories'}
            </a>
            <a href="/tag/" className="hover:underline">
              {locale === 'zh' ? '场景标签' : 'Tags'}
            </a>
            <a href="/analytics/" className="hover:underline">
              {locale === 'zh' ? '阅读与搜索分析' : 'Analytics'}
            </a>
            <a href="/rss/price-drops.xml" className="hover:underline">
              RSS
            </a>
            <a href="/submit" className="hover:underline">
              {locale === 'zh' ? '提交收录' : 'Submit'}
            </a>
            <a href="/about/" className="hover:underline">
              {locale === 'zh' ? '关于 / 隐私 / 免责' : 'About / Privacy / Disclaimer'}
            </a>
            <a href="https://solocasebook.com/" target="_blank" rel="noopener" className="hover:underline">
              {locale === 'zh' ? 'SoloCasebook 出海案例库' : 'SoloCasebook'}
            </a>
          </nav>
        </div>
      </footer>

      <AppDetailDialog
        app={detailApp?.app ?? null}
        contextCountryKey={detailApp?.countryKey ?? null}
        snapshot={snapshot}
        locale={locale}
        isSaved={detailApp ? isSaved(detailApp.app.id) : false}
        tagsPayload={tagsPayload}
        teardownSlug={detailApp ? teardownSlugByAppId.get(detailApp.app.id) ?? null : null}
        onToggleSave={handleToggleSave}
        onFlyToCountry={(cc) => {
          setSelectedCountry(cc);
          selectTab('globe');
        }}
        onSelectTag={(tag) => openSearch('', tag)}
        onOpenTeardown={(slug) => openTeardown(slug)}
        onOpenSubmit={submitEnabled() ? () => selectTab('submit') : undefined}
        onClose={() => setDetailApp(null)}
      />

      <CommandPalette
        open={cmdOpen}
        snapshot={snapshot}
        locale={locale}
        onClose={() => setCmdOpen(false)}
        onPickCountry={(cc) => {
          setSelectedCountry(cc);
          selectTab('globe');
        }}
        onPickApp={(app) => setDetailApp({ app, countryKey: null })}
        onOpenTeardown={(slug) => openTeardown(slug)}
        onOpenSearch={(q, tag) => openSearch(q, tag ?? '')}
      />

      <SyncStatusDialog
        open={syncOpen}
        snapshot={snapshot}
        history={syncHistory}
        selectedCountryKey={selectedCountry}
        locale={locale}
        liveUpdatedLabel={liveUpdatedLabel}
        onClose={() => setSyncOpen(false)}
        onCheckLatestSnapshot={handleCheckLatestSnapshot}
        onLiveRefreshCountry={handleLiveRefreshCountry}
      />
    </div>
  );
}
