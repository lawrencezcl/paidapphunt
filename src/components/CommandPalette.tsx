import { ArrowRight, BookOpen, Search, Star, Tag, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAppHeadlinePrice } from '../lib/currency';
import { COPY } from '../lib/i18n';
import { loadSearchData, searchCatalog, tagDisplayCount, type SearchData } from '../lib/searchEngine';
import type { AppMeta, GlobalSnapshot, Locale } from '../types';
import { AppIcon } from './AppIcon';

interface CommandPaletteProps {
  open: boolean;
  snapshot: GlobalSnapshot;
  locale: Locale;
  onClose: () => void;
  onPickCountry: (countryKey: string) => void;
  onPickApp: (app: AppMeta) => void;
  onOpenTeardown?: (slug: string) => void;
  onOpenSearch?: (query: string, tag?: string) => void;
}

type NavItem =
  | { kind: 'country'; id: string; key: string }
  | { kind: 'tag'; id: string; tagId: string; label: string }
  | { kind: 'teardown'; id: string; slug: string }
  | { kind: 'app'; id: string; app: AppMeta }
  | { kind: 'searchAll'; id: string };

export function CommandPalette({
  open,
  snapshot,
  locale,
  onClose,
  onPickCountry,
  onPickApp,
  onOpenTeardown,
  onOpenSearch,
}: CommandPaletteProps) {
  const t = COPY[locale];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [query, setQuery] = useState('');
  const [searchData, setSearchData] = useState<SearchData | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setQuery('');
      setActiveIndex(0);
      if (!dialog.open) dialog.showModal();
      loadSearchData().then((loaded) => setSearchData(loaded));
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let outside = false;
    const check = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const down = (e: PointerEvent) => {
      outside = check(e);
    };
    const up = (e: PointerEvent) => {
      if (outside && check(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', down);
    dialog.addEventListener('pointerup', up);
    return () => {
      dialog.removeEventListener('pointerdown', down);
      dialog.removeEventListener('pointerup', up);
    };
  }, []);

  const results = useMemo(() => {
    const q = query.trim();
    return searchCatalog(snapshot, searchData, {
      query: q,
      locale,
      countryLimit: 6,
      tagLimit: q ? 6 : 4,
      teardownLimit: q ? 4 : 2,
      appLimit: q ? 8 : 6,
    });
  }, [query, snapshot, searchData, locale]);

  const navItems = useMemo<NavItem[]>(() => {
    const list: NavItem[] = [];
    for (const m of results.countries) {
      list.push({ kind: 'country', id: `c:${m.key}`, key: m.key });
    }
    for (const { tag } of results.tags) {
      list.push({
        kind: 'tag',
        id: `t:${tag.id}`,
        tagId: tag.id,
        label: locale === 'zh' ? tag.labelZh : tag.labelEn,
      });
    }
    for (const { item } of results.teardowns) {
      list.push({ kind: 'teardown', id: `d:${item.slug}`, slug: item.slug });
    }
    for (const hit of results.apps) {
      list.push({ kind: 'app', id: `a:${hit.app.id}`, app: hit.app });
    }
    if (onOpenSearch) {
      list.push({ kind: 'searchAll', id: 'action:search-all' });
    }
    return list;
  }, [results, locale, onOpenSearch]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= navItems.length && navItems.length > 0) {
      setActiveIndex(navItems.length - 1);
    }
  }, [navItems.length, activeIndex]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const indexOfId = (id: string) => navItems.findIndex((item) => item.id === id);

  const executeItem = (item: NavItem) => {
    if (item.kind === 'country') {
      onPickCountry(item.key);
      dialogRef.current?.close();
      return;
    }
    if (item.kind === 'tag') {
      if (onOpenSearch) {
        onOpenSearch('', item.tagId);
        dialogRef.current?.close();
      } else {
        setQuery(item.label);
      }
      return;
    }
    if (item.kind === 'teardown') {
      if (onOpenTeardown) {
        onOpenTeardown(item.slug);
        dialogRef.current?.close();
      } else if (onOpenSearch) {
        onOpenSearch(query.trim());
        dialogRef.current?.close();
      }
      return;
    }
    if (item.kind === 'app') {
      onPickApp(item.app);
      dialogRef.current?.close();
      return;
    }
    if (item.kind === 'searchAll' && onOpenSearch) {
      onOpenSearch(query.trim());
      dialogRef.current?.close();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      dialogRef.current?.close();
      return;
    }
    if (navItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + navItems.length) % navItems.length);
    } else if (e.key === 'Enter') {
      const target = navItems[activeIndex];
      if (target) {
        e.preventDefault();
        executeItem(target);
      }
    }
  };

  const highlightStyle = (idx: number) =>
    idx === activeIndex
      ? {
          outline: '2px solid var(--accent)',
          outlineOffset: '-2px',
          background: 'color-mix(in srgb, var(--accent) 12%, var(--surface-muted))',
        }
      : undefined;

  const hasResults =
    results.countries.length > 0 ||
    results.tags.length > 0 ||
    results.teardowns.length > 0 ||
    results.apps.length > 0;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-label={t.cmdTitle}
      onClose={onClose}
      className="cmd-dialog"
    >
      <div className="flex flex-col max-h-[76dvh]" onKeyDown={handleKeyDown}>
        <div className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--fg-muted)' }} />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.cmdPlaceholder}
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--fg)' }}
          />
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={t.close}
            className="rounded-md p-1 cursor-pointer"
            style={{ color: 'var(--fg-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-3 space-y-4">
          {results.countries.length > 0 && (
            <div className="space-y-1.5">
              <div className="px-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                {t.cmdCountries}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {results.countries.map((m) => {
                  const idx = indexOfId(`c:${m.key}`);
                  return (
                    <button
                      key={m.key}
                      ref={(el) => {
                        if (idx >= 0) itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                      onClick={() => executeItem({ kind: 'country', id: `c:${m.key}`, key: m.key })}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer"
                      style={{ background: 'var(--surface-muted)', color: 'var(--fg)', ...highlightStyle(idx) }}
                    >
                      <span className="font-mono-num font-bold" style={{ color: 'var(--accent)' }}>
                        {m.code}
                      </span>
                      <span className="truncate">{locale === 'zh' ? m.zh : m.en}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {results.tags.length > 0 && (
            <div className="space-y-1.5">
              <div className="px-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                <Tag className="h-3 w-3" />
                {locale === 'zh' ? '标签' : 'Tags'}
              </div>
              <div className="flex flex-wrap gap-1.5 px-1">
                {results.tags.map(({ tag }) => {
                  const idx = indexOfId(`t:${tag.id}`);
                  const label = locale === 'zh' ? tag.labelZh : tag.labelEn;
                  return (
                    <button
                      key={tag.id}
                      ref={(el) => {
                        if (idx >= 0) itemRefs.current[idx] = el;
                      }}
                      type="button"
                      onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                      onClick={() => executeItem({ kind: 'tag', id: `t:${tag.id}`, tagId: tag.id, label })}
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer"
                      style={{
                        borderColor: 'var(--border)',
                        background: 'var(--surface-muted)',
                        color: 'var(--fg)',
                        ...highlightStyle(idx),
                      }}
                    >
                      <span>{label}</span>
                      <span className="font-mono-num text-[10px] opacity-60">{tagDisplayCount(tag)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {results.teardowns.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                <BookOpen className="h-3 w-3" />
                {locale === 'zh' ? '深度拆解' : 'Teardowns'}
              </div>
              {results.teardowns.map(({ item }) => {
                const idx = indexOfId(`d:${item.slug}`);
                return (
                  <button
                    key={item.slug}
                    ref={(el) => {
                      if (idx >= 0) itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                    onClick={() => executeItem({ kind: 'teardown', id: `d:${item.slug}`, slug: item.slug })}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer"
                    style={{ color: 'var(--fg)', ...highlightStyle(idx) }}
                  >
                    <BookOpen className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{item.title}</div>
                      <div className="truncate text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        {item.appName} · {item.date}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {results.apps.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                {t.cmdApps}
              </div>
              {results.apps.map((hit) => {
                const { app } = hit;
                const idx = indexOfId(`a:${app.id}`);
                return (
                  <button
                    key={app.id}
                    ref={(el) => {
                      if (idx >= 0) itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                    onClick={() => executeItem({ kind: 'app', id: `a:${app.id}`, app })}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer"
                    style={{ color: 'var(--fg)', ...highlightStyle(idx) }}
                  >
                    <AppIcon name={app.name} src={app.icon} size="xs" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{app.name}</div>
                      <div className="truncate" style={{ color: 'var(--fg-muted)' }}>
                        {app.developer}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono-num text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                      {hit.ratingStatus === 'rated' && app.rating !== null ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="h-3 w-3 fill-current" style={{ color: 'var(--accent)' }} />
                          {app.rating.toFixed(1)}
                        </span>
                      ) : (
                        <span>{hit.ratingStatus === 'unrated' ? (locale === 'zh' ? '暂无评分' : 'Unrated') : (locale === 'zh' ? '待抓取' : 'Pending')}</span>
                      )}
                      <span>{formatAppHeadlinePrice(app) !== '—' ? formatAppHeadlinePrice(app) : (hit.usPrice > 0 ? `$${hit.usPrice.toFixed(2)}` : '—')}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!hasResults && (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>
              {t.cmdEmpty}
            </div>
          )}
        </div>

        {onOpenSearch && (
          <div className="border-t p-2.5" style={{ borderColor: 'var(--border)' }}>
            {(() => {
              const idx = indexOfId('action:search-all');
              return (
                <button
                  ref={(el) => {
                    if (idx >= 0) itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                  onClick={() => executeItem({ kind: 'searchAll', id: 'action:search-all' })}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    background: 'var(--surface-muted)',
                    color: 'var(--fg)',
                    ...highlightStyle(idx),
                  }}
                >
                  <span>
                    {locale === 'zh'
                      ? `在全站搜索中查看全部结果${query.trim() ? `（${query.trim()}）` : ''}`
                      : `View all results in Search${query.trim() ? ` for "${query.trim()}"` : ''}`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                </button>
              );
            })()}
          </div>
        )}
      </div>
    </dialog>
  );
}
