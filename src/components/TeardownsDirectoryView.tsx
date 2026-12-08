import {
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type CatalogTotals, type TeardownSummary } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import { formatCompactNumber } from '../lib/radar';
import type { PlatformFilter } from '../types/radar';
import { AppIcon } from './AppIcon';

const PAGE_LIMIT = 24;

interface TeardownsDirectoryViewProps {
  locale: Locale;
  savedIds: ReadonlySet<string>;
  savedCount: number;
  onToggleSave: (appId: string) => void;
  onOpenTeardown: (slug: string) => void;
  onOpenAnalyze: () => void;
}

export function TeardownsDirectoryView({
  locale,
  savedIds,
  savedCount,
  onToggleSave,
  onOpenTeardown,
  onOpenAnalyze,
}: TeardownsDirectoryViewProps) {
  const t = COPY[locale];
  const [items, setItems] = useState<TeardownSummary[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [platformCounts, setPlatformCounts] = useState<CatalogTotals>({
    all: 1000,
    ios: 500,
    android: 500,
  });
  const [total, setTotal] = useState<number>(1000);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);

  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [onlyEasy, setOnlyEasy] = useState<boolean>(false);
  const [onlySaved, setOnlySaved] = useState<boolean>(false);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q') ?? '';
  });
  const [debouncedQuery, setDebouncedQuery] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('q') ?? '').trim();
  });
  const [layout, setLayout] = useState<'list' | 'grid'>('list');

  // Debounce search input cleanly so typing doesn't hammer the API
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [platform, onlyEasy, onlySaved, selectedGenre, debouncedQuery]);

  // Serialize savedIds only when onlySaved is active
  const savedIdsKey = onlySaved ? Array.from(savedIds).sort().join(',') : '';

  useEffect(() => {
    let active = true;

    if (onlySaved && savedIds.size === 0) {
      setItems([]);
      setTotal(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    setLoading(true);
    api
      .listTeardowns({
        platform,
        genre: selectedGenre,
        q: debouncedQuery,
        onlyEasy,
        savedIds: onlySaved ? Array.from(savedIds) : undefined,
        page,
        limit: PAGE_LIMIT,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.teardowns);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        if (res.platformCounts) setPlatformCounts(res.platformCounts);
        if (res.genres?.length) setGenres(res.genres);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [platform, selectedGenre, debouncedQuery, onlyEasy, onlySaved, savedIdsKey, page]);

  const hasFilters =
    platform !== 'all' ||
    onlyEasy ||
    onlySaved ||
    selectedGenre !== 'all' ||
    searchQuery.trim().length > 0;

  const pageStart = (page - 1) * PAGE_LIMIT;

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-5 border-b border-slate-200 pb-8 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Reverse-Engineering Archive ·{' '}
            <span className="font-mono tabular-nums">
              {platformCounts.all.toLocaleString()}
            </span>{' '}
            Published Reports ({platformCounts.ios} iOS · {platformCounts.android} AOS)
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Paid App Teardown Library
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Every single cataloged iOS &amp; Android app includes a full 5-section reverse-engineering report—official store screens, willingness-to-pay psychology, 1–2 star hijack angles, and open-source MVP blueprints.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAnalyze}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.analyzeApp}
          </button>
        </div>
      </section>

      {/* Platform Switcher + Category Select + Search + Saved + Grid/List Filter Toolbar */}
      <section
        aria-label="Teardown filters"
        className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Filter teardowns by platform"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
          >
            {(
              [
                {
                  id: 'all' as PlatformFilter,
                  label: `${t.platformAll} (${platformCounts.all.toLocaleString()})`,
                },
                {
                  id: 'ios' as PlatformFilter,
                  label: `${t.platformIos} (${platformCounts.ios})`,
                },
                {
                  id: 'android' as PlatformFilter,
                  label: `${t.platformAndroid} (${platformCounts.android})`,
                },
              ] as const
            ).map((opt) => {
              const active = platform === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPlatform(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label htmlFor="teardowns-genre" className="sr-only">
            Filter by category
          </label>
          <select
            id="teardowns-genre"
            value={selectedGenre}
            onChange={(e) => setSelectedGenre(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="all">{t.allCategories}</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={onlyEasy}
            onClick={() => setOnlyEasy((v) => !v)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlyEasy
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            Solo ≤ 4
          </button>

          <button
            type="button"
            aria-pressed={onlySaved}
            onClick={() => setOnlySaved((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlySaved
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${onlySaved ? 'fill-current' : ''}`} />
            {t.savedWatchlist} ({savedCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <label htmlFor="teardowns-search" className="sr-only">
              Search teardowns
            </label>
            <input
              id="teardowns-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 1,000 reports..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div
            role="group"
            aria-label="Teardown layout view"
            className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900"
          >
            <button
              type="button"
              aria-pressed={layout === 'list'}
              aria-label="Editorial list layout"
              onClick={() => setLayout('list')}
              className={`rounded-md p-1.5 transition-colors ${
                layout === 'list'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-pressed={layout === 'grid'}
              aria-label="Visual screenshot grid layout"
              onClick={() => setLayout('grid')}
              className={`rounded-md p-1.5 transition-colors ${
                layout === 'grid'
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading teardowns...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            No teardown reports match these filters
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Clear your platform, category, or watchlist filters to browse all 1,000 reverse-engineering reports.
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setPlatform('all');
                setOnlyEasy(false);
                setOnlySaved(false);
                setSelectedGenre('all');
                setSearchQuery('');
              }}
              className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-blue-600"
            >
              {t.resetFilters}
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            className={
              layout === 'grid'
                ? 'grid grid-cols-1 gap-5 md:grid-cols-2'
                : 'grid grid-cols-1 gap-5'
            }
          >
            {items.map((item) => {
              const shots = (item.screenshots ?? []).slice(0, 3);
              const diffPct = Math.min(100, Math.max(10, item.app.soloBuildDifficulty * 10));
              const saved = savedIds.has(item.app.id);

              return (
                <article
                  key={item.id}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                >
                  <div
                    className={
                      layout === 'grid'
                        ? 'flex h-full flex-col justify-between gap-5'
                        : 'grid grid-cols-1 items-center gap-6 lg:grid-cols-12'
                    }
                  >
                    {/* Editorial Summary Column */}
                    <div className={`space-y-3 ${layout === 'list' ? 'lg:col-span-8' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <AppIcon
                            name={item.app.name}
                            iconUrl={item.app.iconUrl}
                            accent={item.app.iconAccent}
                            size="lg"
                          />
                          <div className="min-w-0 space-y-1">
                            <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                {item.app.platform === 'android' ? 'AOS' : 'iOS'}
                              </span>
                              {item.isEditorialPick && (
                                <>
                                  <span>·</span>
                                  <span className="font-semibold text-blue-700 dark:text-blue-400">
                                    Editor Pick
                                  </span>
                                </>
                              )}
                              <span>·</span>
                              <span>{item.app.primaryGenre}</span>
                              <span>·</span>
                              <span>
                                {item.app.backendDependency === 'local_only'
                                  ? 'Local-Only ($0)'
                                  : 'Light Cloud'}
                              </span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">
                                {item.app.estimatedMvpWeeks}w MVP
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="h-3 w-3" />
                                {item.readMinutes || 4}m read
                              </span>
                            </p>

                            <h2 className="text-lg font-bold tracking-tight text-slate-950 sm:text-xl dark:text-white">
                              <button
                                type="button"
                                onClick={() => onOpenTeardown(item.slug)}
                                className="text-left transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                              >
                                {item.title}
                              </button>
                            </h2>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onToggleSave(item.app.id)}
                          aria-label={saved ? `Remove ${item.app.name} from saved` : `Save ${item.app.name}`}
                          aria-pressed={saved}
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                            saved
                              ? 'border-blue-600 bg-blue-50 text-blue-600 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-400'
                              : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-700 dark:border-slate-800 dark:bg-slate-950'
                          }`}
                        >
                          <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.tldrSummary}
                      </p>

                      {layout === 'grid' && shots.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenTeardown(item.slug)}
                          aria-label={`Inspect ${item.app.name} screenshots and teardown`}
                          className="grid w-full grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 transition-colors group-hover:border-blue-300 dark:border-slate-800 dark:bg-slate-950/60 dark:group-hover:border-blue-800"
                        >
                          {shots.map((url, idx) => (
                            <div
                              key={url}
                              className="aspect-[9/16] overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                            >
                              <img
                                src={url}
                                alt={`${item.app.name} screen ${idx + 1}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover object-top"
                              />
                            </div>
                          ))}
                        </button>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500 dark:text-slate-400">
                              Solo Difficulty
                            </span>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${
                                  item.app.soloBuildDifficulty <= 3
                                    ? 'bg-emerald-500'
                                    : item.app.soloBuildDifficulty <= 6
                                      ? 'bg-amber-500'
                                      : 'bg-red-500'
                                }`}
                                style={{ width: `${diffPct}%` }}
                              />
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                              {item.app.soloBuildDifficulty}/10
                            </span>
                          </div>

                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {item.voteWorthBuilding} worth rebuilding ·{' '}
                            {formatCompactNumber(item.viewCount)} views
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenTeardown(item.slug)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-blue-500 dark:hover:text-white"
                        >
                          {t.readTeardown}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mini Store Screenshot Preview Strip (List Layout) */}
                    {layout === 'list' && shots.length > 0 && (
                      <div className="lg:col-span-4">
                        <button
                          type="button"
                          onClick={() => onOpenTeardown(item.slug)}
                          aria-label={`Inspect ${item.app.name} screenshots and teardown`}
                          className="grid w-full grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 transition-colors group-hover:border-blue-300 dark:border-slate-800 dark:bg-slate-950/60 dark:group-hover:border-blue-800"
                        >
                          {shots.map((url, idx) => (
                            <div
                              key={url}
                              className="aspect-[9/16] overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                            >
                              <img
                                src={url}
                                alt={`${item.app.name} screen ${idx + 1}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover object-top"
                              />
                            </div>
                          ))}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Server-Backed Pagination Bar */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <p className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                Showing {pageStart + 1}–{Math.min(pageStart + PAGE_LIMIT, total)} of{' '}
                {total.toLocaleString()} reports
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t.prevPage}
                </button>
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {t.nextPage}
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
