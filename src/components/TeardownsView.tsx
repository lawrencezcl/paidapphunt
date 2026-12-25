import { ArrowLeft, ArrowRight, ExternalLink, Eye, Newspaper, Search, Tag } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatAppHeadlinePrice } from '../lib/currency';
import { COPY, genreLabel } from '../lib/i18n';
import {
  fetchTeardownViewsBatch,
  trackTeardownView,
  type ViewCounts,
  type ViewCountsDetailed,
} from '../lib/track';
import type {
  AppMeta,
  GlobalSnapshot,
  Locale,
  TeardownArticle,
  TeardownIndexItem,
  TagsPayload,
} from '../types';
import { AppIcon } from './AppIcon';

export interface TeardownsViewProps {
  items: TeardownIndexItem[];
  loadingIndex: boolean;
  activeSlug: string | null;
  snapshot: GlobalSnapshot;
  locale: Locale;
  tagsPayload?: TagsPayload | null;
  onSelectSlug: (slug: string | null) => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
}

// In-memory article cache keyed by slug so switching back to an already-read teardown is instant.
const articleCache = new Map<string, TeardownArticle>();

function formatWordCount(count: number, locale: Locale, unit: string): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  if (locale === 'en' && count >= 1000) {
    return `${(count / 1000).toFixed(1)}k ${unit}`;
  }
  return `${count.toLocaleString()} ${unit}`;
}

export function TeardownsView({
  items,
  loadingIndex,
  activeSlug,
  snapshot,
  locale,
  tagsPayload = null,
  onSelectSlug,
  onSelectApp,
}: TeardownsViewProps) {
  const t = COPY[locale];
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [article, setArticle] = useState<TeardownArticle | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [viewCounts, setViewCounts] = useState<ViewCounts | null>(null);
  const [listViews, setListViews] = useState<Record<string, ViewCountsDetailed>>({});

  const tagLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const tag of tagsPayload?.tags ?? []) {
      map.set(tag.id, locale === 'zh' ? tag.labelZh : tag.labelEn);
    }
    return map;
  }, [tagsPayload, locale]);

  const resolveTagLabels = (slug: string): Array<{ id: string; label: string }> => {
    const ids = tagsPayload?.teardownTags?.[slug] ?? [];
    return ids.map((id) => ({ id, label: tagLabelById.get(id) ?? id }));
  };

  // Anonymous view counter for the open article (deduped per browser session).
  useEffect(() => {
    setViewCounts(null);
    if (!activeSlug) return;
    let cancelled = false;
    void trackTeardownView(activeSlug, (counts) => {
      if (!cancelled) setViewCounts(counts);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  // Batch counters for the list cards (one request for up to 50 slugs).
  useEffect(() => {
    if (activeSlug || items.length === 0) return;
    let cancelled = false;
    void fetchTeardownViewsBatch(items.map((i) => i.slug)).then((map) => {
      if (!cancelled) setListViews(map);
    });
    return () => {
      cancelled = true;
    };
  }, [items, activeSlug]);

  useEffect(() => {
    if (!activeSlug) {
      setArticle(null);
      setArticleError(null);
      setArticleLoading(false);
      return;
    }

    const cached = articleCache.get(activeSlug);
    if (cached) {
      setArticle(cached);
      setArticleError(null);
      setArticleLoading(false);
      window.scrollTo({ top: 0 });
      return;
    }

    let cancelled = false;
    setArticle(null);
    setArticleError(null);
    setArticleLoading(true);
    window.scrollTo({ top: 0 });

    fetch(`/data/teardowns/${encodeURIComponent(activeSlug)}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<TeardownArticle>;
      })
      .then((data) => {
        if (cancelled) return;
        articleCache.set(activeSlug, data);
        setArticle(data);
        setArticleLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setArticleError(err instanceof Error ? err.message : 'Network error');
        setArticleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSlug, retryToken]);

  const genres = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      const key = item.genreId || item.genreLabel;
      if (key && !map.has(key)) {
        map.set(key, genreLabel(item.genreId, locale, item.genreLabel));
      }
    }
    return [...map.entries()];
  }, [items, locale]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (genreFilter !== 'all') {
        const key = item.genreId || item.genreLabel;
        if (key !== genreFilter) return false;
      }
      if (!q) return true;
      return `${item.title} ${item.appName} ${item.developer} ${item.summary} ${item.genreLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, genreFilter]);

  if (activeSlug) {
    const indexMeta = items.find((i) => i.slug === activeSlug) ?? null;
    const displayMeta = article ?? indexMeta;
    const linkedApp = displayMeta ? snapshot.apps[displayMeta.appId] ?? null : null;
    const canonicalHref = `/teardown/${encodeURIComponent(activeSlug)}/`;
    const articleTags = resolveTagLabels(activeSlug);
    const myTags = new Set(articleTags.map((tag) => tag.id));
    const related = items
      .filter((i) => i.slug !== activeSlug)
      .map((item) => {
        const ids = tagsPayload?.teardownTags?.[item.slug] ?? item.tags ?? [];
        const shared = ids.reduce((n, id) => (myTags.has(id) ? n + 1 : n), 0);
        return { item, shared };
      })
      .sort(
        (a, b) =>
          b.shared - a.shared ||
          b.item.date.localeCompare(a.item.date) ||
          a.item.slug.localeCompare(b.item.slug),
      )
      .slice(0, 3)
      .map((entry) => entry.item);
    const tocItems = article?.toc ?? [];
    const quickRead = article?.quickRead ?? null;
    const appStoreHref = displayMeta?.appId ? `https://apps.apple.com/app/id${displayMeta.appId}` : '';

    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectSlug(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface)',
              color: 'var(--fg)',
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.teardownBack}
          </button>

          <a
            href={canonicalHref}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-mono-num transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface)',
              color: 'var(--fg-muted)',
            }}
          >
            {t.teardownStaticUrl}: {canonicalHref}
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
          <article
            className="rounded-2xl border p-5 sm:p-8 space-y-6 min-w-0"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
          >
            {/* Article Header */}
            {displayMeta && (
              <header className="space-y-4 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="rounded-md px-2 py-0.5 font-semibold"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {genreLabel(displayMeta.genreId, locale, displayMeta.genreLabel)}
                  </span>
                  {displayMeta.date && (
                    <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                      {displayMeta.date}
                    </span>
                  )}
                  {displayMeta.wordCount > 0 && (
                    <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                      · {formatWordCount(displayMeta.wordCount, locale, t.teardownWordUnit)}
                    </span>
                  )}
                  {viewCounts && (
                    <span
                      className="inline-flex items-center gap-1 font-mono-num"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      <Eye className="h-3 w-3" />
                      {locale === 'zh'
                        ? `阅读 ${viewCounts.total.toLocaleString()}`
                        : `${viewCounts.total.toLocaleString()} views`}
                      {viewCounts.today > 0
                        ? locale === 'zh'
                          ? ` · 今日 ${viewCounts.today}`
                          : ` · ${viewCounts.today} today`
                        : ''}
                    </span>
                  )}
                </div>

                <h1
                  className="text-xl sm:text-3xl font-bold tracking-tight leading-snug"
                  style={{ color: 'var(--fg)' }}
                >
                  {displayMeta.title}
                </h1>

                {displayMeta.summary && (
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {displayMeta.summary}
                  </p>
                )}

                {articleTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag className="h-3 w-3" style={{ color: 'var(--fg-muted)' }} />
                    {articleTags.map((tag) => (
                      <a
                        key={tag.id}
                        href={`/search?tag=${encodeURIComponent(tag.id)}`}
                        className="rounded-full border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                        style={{
                          borderColor: 'var(--border)',
                          background: 'var(--surface-muted)',
                          color: 'var(--fg-muted)',
                        }}
                      >
                        {tag.label}
                      </a>
                    ))}
                  </div>
                )}

                {/* Linked App Bar + pinned CTAs */}
                <div
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border p-3.5"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {linkedApp ? (
                      <AppIcon name={linkedApp.name} src={linkedApp.icon} size="md" />
                    ) : (
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                      >
                        <Newspaper className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold" style={{ color: 'var(--fg)' }}>
                        {linkedApp?.name || displayMeta.appName}
                      </div>
                      <div className="truncate text-xs" style={{ color: 'var(--fg-muted)' }}>
                        {linkedApp?.developer || displayMeta.developer}
                        {linkedApp?.usFormattedPrice ? ` · ${formatAppHeadlinePrice(linkedApp)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {appStoreHref && (
                      <a
                        href={appStoreHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold hover:opacity-85"
                        style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
                      >
                        Open in App Store ↗
                      </a>
                    )}
                    {displayMeta.appId && (
                      <a
                        href={`/app/${displayMeta.appId}/`}
                        onClick={(e) => {
                          if (linkedApp && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                            e.preventDefault();
                            onSelectApp(linkedApp, null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                        style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                      >
                        {locale === 'zh' ? '查看榜单/元数据 →' : 'View chart data →'}
                      </a>
                    )}
                  </div>
                </div>

                {/* 3-Minute Quick-Read Card (PAH-R07) */}
                {quickRead && (
                  <section
                    aria-label={locale === 'zh' ? '3 分钟速读卡' : '3-minute quick read'}
                    className="rounded-xl border p-4 space-y-3"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--cool) 35%, transparent)',
                      background: 'color-mix(in srgb, var(--cool) 6%, transparent)',
                    }}
                  >
                    <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--cool)' }}>
                      {locale === 'zh' ? '3 分钟速读卡' : '3-Minute Quick Read'}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs leading-relaxed">
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '定价策略' : 'Pricing'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.pricing}</p>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '核心打法 / 护城河' : 'Core Moat'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.moat}</p>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '3 条可抄经验' : '3 Key Lessons'}
                        </div>
                        <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--fg-muted)' }}>
                          {quickRead.lessons.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '数据口径与抓取时间' : 'Data Scope & Snapshot'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.dataScope}</p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Mobile collapsible TOC */}
                {tocItems.length > 0 && (
                  <details
                    className="lg:hidden rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                  >
                    <summary className="cursor-pointer font-semibold" style={{ color: 'var(--fg)' }}>
                      {locale === 'zh' ? `文章目录（${tocItems.length} 节）` : `Table of Contents (${tocItems.length})`}
                    </summary>
                    <ul className="mt-2 space-y-1.5 pl-1">
                      {tocItems.map((item) => (
                        <li key={item.id}>
                          <a href={`#${item.id}`} className="hover:underline" style={{ color: 'var(--cool)' }}>
                            {item.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </header>
            )}

            {/* Article Body */}
            {articleLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16">
                <div
                  className="h-7 w-7 animate-spin rounded-full border-2 border-t-transparent"
                  style={{ borderColor: 'var(--border-strong)', borderTopColor: 'var(--accent)' }}
                />
                <p className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                  {t.teardownLoading}
                </p>
              </div>
            ) : articleError ? (
              <div className="py-12 text-center space-y-4">
                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                  {t.teardownLoadError}
                </p>
                <p className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                  {articleError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetryToken((n) => n + 1)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {t.retry}
                  </button>
                  <a
                    href={canonicalHref}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                  >
                    {t.teardownStaticUrl}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ) : article ? (
              // Source trust: article.html is build-time pre-rendered from local content/teardowns/*.md
              // and served same-origin at /data/teardowns/<slug>.json (never arbitrary user HTML).
              <div
                className="teardown-prose"
                dangerouslySetInnerHTML={{ __html: article.html }}
              />
            ) : null}
          </article>

          {/* Desktop Sticky TOC Sidebar (PAH-R07) */}
          {tocItems.length > 0 && (
            <aside
              aria-label={locale === 'zh' ? '章节目录' : 'Table of contents'}
              className="hidden lg:block sticky top-20 rounded-2xl border p-4 space-y-2.5 text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
            >
              <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                {locale === 'zh' ? '目录' : 'Contents'}
              </div>
              <nav className="space-y-1.5">
                {tocItems.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block leading-snug hover:underline"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </aside>
          )}
        </div>

        {/* Bottom Actions + Related Teardowns */}
        {related.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              {t.teardownRelated}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {related.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => onSelectSlug(item.slug)}
                  className="flex flex-col justify-between gap-2 rounded-2xl border p-4 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-mono-num" style={{ color: 'var(--accent)' }}>
                      {genreLabel(item.genreId, locale, item.genreLabel)}
                    </div>
                    <div className="text-xs font-bold leading-snug line-clamp-2" style={{ color: 'var(--fg)' }}>
                      {item.title}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {item.appName} · {item.date}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Header */}
      <div
        className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.teardownTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownSubtitle}
          </p>
        </div>
        <div className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
          {filteredItems.length} / {items.length}
        </div>
      </div>

      {/* Search & Genre Filter */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGenreFilter('all')}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              borderColor: genreFilter === 'all' ? 'var(--accent)' : 'var(--border)',
              background: genreFilter === 'all' ? 'var(--accent)' : 'var(--surface-solid)',
              color: genreFilter === 'all' ? 'var(--accent-fg)' : 'var(--fg-muted)',
            }}
          >
            {t.teardownAllGenres}
          </button>
          {genres.map(([key, label]) => {
            const active = genreFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setGenreFilter(key)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  background: active ? 'var(--accent)' : 'var(--surface-solid)',
                  color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--fg-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.teardownSearchPlaceholder}
            className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          />
        </div>
      </div>

      {/* Article Cards */}
      {loadingIndex ? (
        <div
          className="rounded-2xl border p-14 text-center space-y-3"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <div
            className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-t-transparent"
            style={{ borderColor: 'var(--border-strong)', borderTopColor: 'var(--accent)' }}
          />
          <p className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownLoading}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          className="rounded-2xl border p-14 text-center space-y-3"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <Newspaper className="mx-auto h-7 w-7 opacity-40" />
          <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownEmpty}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const linkedApp = snapshot.apps[item.appId] ?? null;
            const cardTags = resolveTagLabels(item.slug);
            const views = listViews[item.slug]?.total ?? 0;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => onSelectSlug(item.slug)}
                className="group flex flex-col justify-between gap-4 rounded-2xl border p-5 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {linkedApp ? (
                        <AppIcon name={linkedApp.name} src={linkedApp.icon} size="sm" />
                      ) : (
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                          style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                        >
                          <Newspaper className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                          {item.appName}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                          {item.developer}
                        </div>
                      </div>
                    </div>

                    <span
                      className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                        color: 'var(--accent)',
                      }}
                    >
                      {genreLabel(item.genreId, locale, item.genreLabel)}
                    </span>
                  </div>

                  <h2
                    className="text-base font-bold leading-snug line-clamp-2"
                    style={{ color: 'var(--fg)' }}
                  >
                    {item.title}
                  </h2>

                  {item.summary && (
                    <p
                      className="text-xs leading-relaxed line-clamp-3"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      {item.summary}
                    </p>
                  )}

                  {cardTags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {cardTags.slice(0, 3).map((tag) => (
                        <span
                          key={tag.id}
                          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--surface-muted)',
                            color: 'var(--fg-muted)',
                          }}
                        >
                          {tag.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="flex items-center justify-between gap-2 border-t pt-3 text-xs"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {item.date}
                    {item.wordCount > 0
                      ? ` · ${formatWordCount(item.wordCount, locale, t.teardownWordUnit)}`
                      : ''}
                    {views > 0
                      ? locale === 'zh'
                        ? ` · 阅读 ${views.toLocaleString()}`
                        : ` · ${views.toLocaleString()} views`
                      : ''}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 font-semibold whitespace-nowrap"
                    style={{ color: 'var(--accent)' }}
                  >
                    {t.teardownOpenArticle}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
