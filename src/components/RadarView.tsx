import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Compass,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, type TeardownSummary } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import {
  ALLOWED_COUNTRIES,
  applyRadarPreset,
  COUNTRY_META,
  filterChartRows,
  formatCompactNumber,
  formatRankDelta,
  type RadarPresetId,
} from '../lib/radar';
import type { ChartRow, CountryCode, RadarFilters } from '../types/radar';
import { AppIcon } from './AppIcon';

interface RadarViewProps {
  locale: Locale;
  darkMode: boolean;
  onToggleLocale: () => void;
  onToggleDarkMode: () => void;
  onOpenTeardown: (slug: string) => void;
  onOpenAnalyze: (storeId?: string, country?: CountryCode) => void;
}

export function RadarView({
  locale,
  darkMode,
  onToggleLocale,
  onToggleDarkMode,
  onOpenTeardown,
  onOpenAnalyze,
}: RadarViewProps) {
  const t = COPY[locale];
  const [filters, setFilters] = useState<RadarFilters>({
    country: 'us',
    chartType: 'top_paid',
    localOnly: false,
    maxDifficulty: null,
    monetization: 'all',
    onlyRisingOrNew: false,
    onlyWithTeardown: false,
    searchQuery: '',
    sortBy: 'rank',
  });

  const [rows, setRows] = useState<ChartRow[]>([]);
  const [featuredTeardown, setFeaturedTeardown] = useState<TeardownSummary | null>(
    null,
  );
  const [activePreset, setActivePreset] = useState<RadarPresetId | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [totalTeardowns, setTotalTeardowns] = useState<number>(8);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    api
      .listTeardowns()
      .then((res) => {
        if (!active) return;
        const pick =
          res.teardowns.find((td) => (td.screenshots?.length ?? 0) >= 3) ??
          res.teardowns[0] ??
          null;
        setFeaturedTeardown(pick);
      })
      .catch(() => {
        // Non-blocking enhancement
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotice(null);
    api
      .getCharts(filters.country, filters.chartType)
      .then((res) => {
        if (!active) return;
        setRows(res.rows);
        setLastSyncedAt(res.lastSyncedAt);
        setTotalTeardowns(res.totalTeardowns);
      })
      .catch((err) => {
        if (!active) return;
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to load charts.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters.country, filters.chartType]);

  const filteredRows = useMemo(
    () => filterChartRows(rows, filters),
    [rows, filters],
  );

  const metrics = useMemo(() => {
    const localCount = rows.filter(
      (r) => r.app.backendDependency === 'local_only',
    ).length;
    const localPct = rows.length ? Math.round((localCount / rows.length) * 100) : 0;
    const easyCount = rows.filter((r) => r.app.soloBuildDifficulty <= 4).length;
    const arbitrageCount = rows.filter((r) => Boolean(r.arbitrageSignal)).length;
    return { localPct, easyCount, arbitrageCount };
  }, [rows]);

  const handleLiveSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await api.syncCharts(filters.country, filters.chartType);
      setRows(res.rows);
      setLastSyncedAt(res.lastSyncedAt);
      setTotalTeardowns(res.totalTeardowns);
      setNotice({
        kind: 'info',
        text: `Synced ${res.syncedCount ?? res.rows.length} live Apple App Store entries for ${COUNTRY_META[filters.country].code}.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Live sync failed.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const resetFilters = () => {
    setActivePreset(null);
    setFilters((prev) => ({
      ...prev,
      localOnly: false,
      maxDifficulty: null,
      monetization: 'all',
      onlyRisingOrNew: false,
      onlyWithTeardown: false,
      searchQuery: '',
      sortBy: 'rank',
    }));
  };

  const handleApplyPreset = (presetId: RadarPresetId) => {
    if (activePreset === presetId) {
      resetFilters();
      return;
    }
    setActivePreset(presetId);
    setFilters((prev) => applyRadarPreset(prev, presetId));
  };

  const hasActiveFilters =
    filters.localOnly ||
    filters.maxDifficulty !== null ||
    filters.monetization !== 'all' ||
    filters.onlyRisingOrNew ||
    filters.onlyWithTeardown ||
    filters.searchQuery.trim().length > 0;

  return (
    <div className="space-y-8">
      {/* Editorial Hero Header + Workspace Utility Bar */}
      <section className="flex flex-col gap-6 border-b border-slate-200 pb-8 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            paidapphunt.icu · 6 iOS Storefronts · Snapshot{' '}
            <span className="font-mono tabular-nums">
              {lastSyncedAt ? lastSyncedAt.slice(0, 10) : '2026-12-08'}
            </span>
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
            {t.heroTitle}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-400">
            {t.heroSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenAnalyze('', filters.country)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            {t.analyzeApp}
          </button>

          <button
            type="button"
            onClick={handleLiveSync}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? t.syncing : t.syncLive}
          </button>

          <button
            type="button"
            onClick={onToggleLocale}
            aria-label="Toggle language between English and Chinese"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {locale === 'en' ? '中文' : 'EN'}
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </section>

      {/* Full-Width 4-Column KPI Strip */}
      <section
        aria-label="Market snapshot metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 shadow-xs sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800"
      >
        <div className="flex flex-col justify-between bg-white px-5 py-4 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {COUNTRY_META[filters.country].shortEn} Tracked
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {rows.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Non-game iOS apps
          </p>
        </div>

        <div className="flex flex-col justify-between bg-white px-5 py-4 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Local-Only Apps
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {metrics.localPct}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            $0 monthly server cost
          </p>
        </div>

        <div className="flex flex-col justify-between bg-white px-5 py-4 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Solo-Buildable (≤ 4/10)
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {metrics.easyCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            2–4 week MVP window
          </p>
        </div>

        <div className="flex flex-col justify-between bg-white px-5 py-4 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Published Teardowns
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {totalTeardowns}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {metrics.arbitrageCount} cross-region gaps
          </p>
        </div>
      </section>

      {/* Featured Teardown Spotlight with Official App Store Screens */}
      {featuredTeardown && (
        <section
          aria-label="Featured paid app teardown spotlight"
          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-blue-50/70 p-6 shadow-xs dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/30"
        >
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-center gap-3.5">
                <AppIcon
                  name={featuredTeardown.app.name}
                  iconUrl={featuredTeardown.app.iconUrl}
                  accent={featuredTeardown.app.iconAccent}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                    Editor&apos;s Pick Teardown · {featuredTeardown.app.primaryGenre} ·{' '}
                    <span className="font-mono tabular-nums">
                      {featuredTeardown.readMinutes || 4} min read
                    </span>
                  </p>
                  <h2 className="mt-0.5 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                    {featuredTeardown.title}
                  </h2>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {featuredTeardown.tldrSummary}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Solo Difficulty{' '}
                  <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {featuredTeardown.app.soloBuildDifficulty}/10
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>
                  Est. MVP{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {featuredTeardown.app.estimatedMvpWeeks} weeks
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {featuredTeardown.voteWorthBuilding}
                  </strong>{' '}
                  indie builders voted worth rebuilding
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenTeardown(featuredTeardown.slug)}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  Read Full Reverse-Engineering
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  Includes 1–2★ hijack matrix &amp; SQLite schema
                </span>
              </div>
            </div>

            {/* Real iOS App Store Screenshots Visual Showcase */}
            {featuredTeardown.screenshots && featuredTeardown.screenshots.length > 0 && (
              <div className="lg:col-span-5">
                <div className="grid grid-cols-3 gap-2.5">
                  {featuredTeardown.screenshots.slice(0, 3).map((shot, idx) => (
                    <button
                      key={shot}
                      type="button"
                      onClick={() => onOpenTeardown(featuredTeardown.slug)}
                      aria-label={`Open ${featuredTeardown.app.name} teardown and inspect screenshot ${idx + 1}`}
                      className={`group overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100 shadow-sm transition-transform duration-300 hover:-translate-y-1 dark:border-slate-700/80 dark:bg-slate-800 ${
                        idx === 1 ? '-translate-y-1.5 shadow-md' : ''
                      }`}
                    >
                      <div className="aspect-[9/16] w-full overflow-hidden">
                        <img
                          src={shot}
                          alt={`${featuredTeardown.app.name} official App Store screenshot ${idx + 1}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Country Switcher + Chart Type + Guided Indie Presets + Filters */}
      <section aria-label="Chart controls and indie filters" className="space-y-4">
        {/* Friendly 1-Click Guided Discovery Presets */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 mr-1">
            <Compass className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            Quick Lenses:
          </span>
          {(
            [
              {
                id: 'weekend_solo',
                label: 'Weekend Solo Wins (Local-Only + Diff ≤ 4)',
              },
              {
                id: 'rising_teardowns',
                label: 'Rising Apps with Teardowns',
              },
              {
                id: 'upfront_gems',
                label: 'Top-Rated Upfront Gems',
              },
            ] as const
          ).map((preset) => {
            const active = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleApplyPreset(preset.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* 6-Country Segmented Selector */}
          <div
            role="group"
            aria-label="Select App Store country"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
          >
            {ALLOWED_COUNTRIES.map((code) => {
              const active = filters.country === code;
              const meta = COUNTRY_META[code];
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilters((prev) => ({ ...prev, country: code }))}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {meta.code} · {locale === 'zh' ? meta.nameZh : meta.shortEn}
                </button>
              );
            })}
          </div>

          {/* Chart Type Switcher */}
          <div
            role="group"
            aria-label="Select chart channel"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
          >
            <button
              type="button"
              aria-pressed={filters.chartType === 'top_paid'}
              onClick={() =>
                setFilters((prev) => ({ ...prev, chartType: 'top_paid' }))
              }
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.chartType === 'top_paid'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.chartPaid}
            </button>
            <button
              type="button"
              aria-pressed={filters.chartType === 'top_grossing_tools'}
              onClick={() =>
                setFilters((prev) => ({ ...prev, chartType: 'top_grossing_tools' }))
              }
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.chartType === 'top_grossing_tools'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.chartGrossing}
            </button>
          </div>
        </div>

        {/* Indie Developer Killer Filter Bar + Search + Sort */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={filters.localOnly}
              onClick={() =>
                setFilters((prev) => ({ ...prev, localOnly: !prev.localOnly }))
              }
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.localOnly
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.filterLocalOnly}
            </button>

            <button
              type="button"
              aria-pressed={filters.maxDifficulty === 4}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  maxDifficulty: prev.maxDifficulty === 4 ? null : 4,
                }))
              }
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.maxDifficulty === 4
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.filterEasySolo}
            </button>

            <button
              type="button"
              aria-pressed={filters.monetization === 'paid_upfront'}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  monetization:
                    prev.monetization === 'paid_upfront' ? 'all' : 'paid_upfront',
                }))
              }
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.monetization === 'paid_upfront'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.filterPaidUpfront}
            </button>

            <button
              type="button"
              aria-pressed={filters.onlyRisingOrNew}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  onlyRisingOrNew: !prev.onlyRisingOrNew,
                }))
              }
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.onlyRisingOrNew
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.filterRising}
            </button>

            <button
              type="button"
              aria-pressed={filters.onlyWithTeardown}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  onlyWithTeardown: !prev.onlyWithTeardown,
                }))
              }
              className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filters.onlyWithTeardown
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.filterHasTeardown}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2 py-2 text-xs font-semibold text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-white"
              >
                {t.resetFilters}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="radar-search" className="sr-only">
                Search paid apps
              </label>
              <input
                id="radar-search"
                type="search"
                value={filters.searchQuery}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))
                }
                placeholder={t.searchPlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <label htmlFor="radar-sort" className="sr-only">
              Sort order
            </label>
            <select
              id="radar-sort"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  sortBy: e.target.value as RadarFilters['sortBy'],
                }))
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="rank">Sort: Chart Rank</option>
              <option value="delta">Sort: Fastest Rising</option>
              <option value="difficulty">Sort: Easiest Solo Build</option>
              <option value="rating">Sort: Highest Rating</option>
            </select>
          </div>
        </div>
      </section>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300'
              : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* High-Density Data Table */}
      <section
        aria-label="Global paid app leaderboard"
        className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        {loading ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse"
              >
                <div className="flex items-center gap-4">
                  <div className="h-5 w-7 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="space-y-2">
                    <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800/70" />
                  </div>
                </div>
                <div className="h-8 w-28 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.emptyTitle}
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
              {t.emptyBody}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {t.resetFilters}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="w-16 py-3 pl-5 pr-2">{t.colRank}</th>
                  <th className="w-20 px-2 py-3">{t.colDelta}</th>
                  <th className="px-3 py-3">{t.colApp}</th>
                  <th className="px-3 py-3 text-right">{t.colPrice}</th>
                  <th className="px-3 py-3">{t.colModel}</th>
                  <th className="px-3 py-3 text-right">{t.colDifficulty}</th>
                  <th className="px-3 py-3 text-right">{t.colRating}</th>
                  <th className="py-3 pl-3 pr-5 text-right">{t.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRows.map((row) => {
                  const delta = formatRankDelta(row.rankDelta);
                  const backendLabel =
                    row.app.backendDependency === 'local_only'
                      ? 'Local-Only'
                      : row.app.backendDependency === 'light_cloud'
                        ? 'Light Cloud'
                        : 'Heavy Backend';
                  const monetizationLabel =
                    row.app.monetizationType === 'paid_upfront'
                      ? 'Upfront'
                      : row.app.monetizationType === 'subscription'
                        ? 'Subscription'
                        : 'Freemium IAP';

                  return (
                    <tr
                      key={`${row.country}-${row.chartType}-${row.appId}`}
                      className="transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3.5 pl-5 pr-2 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                        #{row.rank}
                      </td>

                      <td className="px-2 py-3.5 font-mono text-xs font-semibold tabular-nums">
                        {delta.direction === 'new' && (
                          <span className="text-blue-700 dark:text-blue-400">
                            NEW
                          </span>
                        )}
                        {delta.direction === 'up' && (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            {delta.label}
                          </span>
                        )}
                        {delta.direction === 'down' && (
                          <span className="inline-flex items-center gap-0.5 text-red-600 dark:text-red-400">
                            <ArrowDownRight className="h-3.5 w-3.5" />
                            {delta.label}
                          </span>
                        )}
                        {delta.direction === 'flat' && (
                          <span className="text-slate-400 dark:text-slate-600">
                            {delta.label}
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3.5">
                        <div className="flex items-start gap-3">
                          <AppIcon
                            name={row.app.name}
                            iconUrl={row.app.iconUrl}
                            accent={row.app.iconAccent}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {row.app.hasTeardown && row.app.teardownSlug ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenTeardown(row.app.teardownSlug!)
                                  }
                                  className="truncate text-left text-sm font-semibold text-slate-950 hover:text-blue-600 hover:underline dark:text-white dark:hover:text-blue-400"
                                >
                                  {row.app.name}
                                </button>
                              ) : (
                                <span className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                                  {row.app.name}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {row.app.developer} · {row.app.primaryGenre} · ID{' '}
                              <span className="font-mono">{row.app.storeId}</span>
                            </p>
                            {row.arbitrageSignal && (
                              <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                                Arbitrage: {row.arbitrageSignal}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-slate-900 whitespace-nowrap dark:text-slate-100">
                        {row.formattedPrice}
                      </td>

                      <td className="px-3 py-3.5 text-xs text-slate-600 whitespace-nowrap dark:text-slate-300">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {backendLabel}
                        </span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span>{monetizationLabel}</span>
                      </td>

                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            row.app.soloBuildDifficulty <= 3
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : row.app.soloBuildDifficulty <= 6
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {row.app.soloBuildDifficulty}/10
                        </span>
                        <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">
                          · {row.app.estimatedMvpWeeks}w
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap dark:text-slate-300">
                        {row.app.averageRating.toFixed(1)} ★
                        <span className="ml-1 text-slate-400">
                          ({formatCompactNumber(row.app.ratingCount)})
                        </span>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        {row.app.hasTeardown && row.app.teardownSlug ? (
                          <button
                            type="button"
                            onClick={() => onOpenTeardown(row.app.teardownSlug!)}
                            className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-600 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-blue-500 dark:hover:text-white"
                          >
                            {t.readTeardown}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenAnalyze(row.app.storeId, filters.country)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-400"
                          >
                            {t.generateTeardown}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
