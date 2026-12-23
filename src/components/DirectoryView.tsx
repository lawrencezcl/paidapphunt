import { Bookmark, Search, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildDirectoryEntries,
  filterAndSortDirectory,
  formatCompactNumber,
} from '../lib/analytics';
import { extractStorefrontCode } from '../lib/currency';
import { CHANNEL_OPTIONS, COPY, GENRE_OPTIONS, genreLabel } from '../lib/i18n';
import type { AppMeta, ChartChannel, GenreKey, GlobalSnapshot, Locale, TagMeta, TagsPayload } from '../types';
import { AppIcon } from './AppIcon';
import { TagStrip } from './TagStrip';

interface DirectoryViewProps {
  snapshot: GlobalSnapshot;
  locale: Locale;
  channel: ChartChannel;
  genre: GenreKey;
  countryFilter: string;
  savedSet: ReadonlySet<string>;
  tagsPayload?: TagsPayload | null;
  onChangeChannel: (ch: ChartChannel) => void;
  onChangeGenre: (g: GenreKey) => void;
  onChangeCountry: (cc: string) => void;
  onToggleSave: (id: string) => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
  onSelectTag?: (tagId: string) => void;
}

export function DirectoryView({
  snapshot,
  locale,
  channel,
  genre,
  countryFilter,
  savedSet,
  tagsPayload,
  onChangeChannel,
  onChangeGenre,
  onChangeCountry,
  onToggleSave,
  onSelectApp,
  onSelectTag,
}: DirectoryViewProps) {
  const t = COPY[locale];
  const [query, setQuery] = useState('');
  const [priceTier, setPriceTier] = useState<'all' | 'free' | 'low' | 'mid' | 'high'>('all');
  const [sortBy, setSortBy] = useState<'reach' | 'rank' | 'price_desc' | 'rating_asc' | 'reviews' | 'updated'>('reach');

  const rawEntries = useMemo(
    () => buildDirectoryEntries(snapshot, channel, genre, countryFilter),
    [snapshot, channel, genre, countryFilter],
  );

  const entries = useMemo(
    () => filterAndSortDirectory(rawEntries, { query, priceTier, sortBy }),
    [rawEntries, query, priceTier, sortBy],
  );

  const marketOptions = useMemo(
    () =>
      Object.entries(snapshot.markets).sort((a, b) =>
        (locale === 'zh' ? a[1].zh : a[1].en).localeCompare(
          locale === 'zh' ? b[1].zh : b[1].en,
          locale === 'zh' ? 'zh-CN' : 'en',
        ),
      ),
    [snapshot.markets, locale],
  );

  const tagMap = useMemo(() => {
    const map = new Map<string, TagMeta>();
    if (tagsPayload?.tags) {
      for (const tag of tagsPayload.tags) map.set(tag.id, tag);
    }
    return map;
  }, [tagsPayload]);

  const getAppTags = (appId: string, limit: number): TagMeta[] => {
    const ids = tagsPayload?.appTags?.[appId];
    if (!ids?.length) return [];
    const out: TagMeta[] = [];
    for (const id of ids) {
      const meta = tagMap.get(id);
      if (meta) out.push(meta);
      if (out.length >= limit) break;
    }
    return out;
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.dirTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.dirSubtitle}
          </p>
        </div>
        <div className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
          {entries.length} {t.appCountLabel} · {snapshot.fetchedDate}
        </div>
      </div>

      {/* Scenario Tag Pills (PAH-R09) */}
      <TagStrip
        tagsPayload={tagsPayload ?? null}
        locale={locale}
        label={locale === 'zh' ? '场景标签 →' : 'Tags →'}
      />

      {/* Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl p-1" style={{ background: 'var(--surface-muted)' }}>
            {CHANNEL_OPTIONS.map((opt) => {
              const active = channel === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onChangeChannel(opt.key)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    background: active ? 'var(--surface-solid)' : 'transparent',
                    color: active ? 'var(--fg)' : 'var(--fg-muted)',
                  }}
                >
                  {locale === 'zh' ? opt.zh : opt.en}
                </button>
              );
            })}
          </div>

          <select
            value={genre}
            onChange={(e) => onChangeGenre(e.target.value as GenreKey)}
            disabled={channel === 'free'}
            className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          >
            {GENRE_OPTIONS.map((g) => (
              <option key={g.key} value={g.key}>
                {locale === 'zh' ? g.zh : g.en}
              </option>
            ))}
          </select>

          <select
            value={countryFilter}
            onChange={(e) => onChangeCountry(e.target.value)}
            className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          >
            <option value="all">{t.dirAllCountries} ({snapshot.countryCount})</option>
            {marketOptions.map(([k, m]) => (
              <option key={k} value={k}>
                {m.code} · {locale === 'zh' ? m.zh : m.en}
              </option>
            ))}
          </select>

          <select
            value={priceTier}
            onChange={(e) => setPriceTier(e.target.value as typeof priceTier)}
            className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          >
            <option value="all">{t.dirAllPrices}</option>
            <option value="free">{t.dirPriceFree}</option>
            <option value="low">{t.dirPriceLow}</option>
            <option value="mid">{t.dirPriceMid}</option>
            <option value="high">{t.dirPriceHigh}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] sm:w-64 lg:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--fg-muted)' }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs outline-none"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--surface-solid)',
                color: 'var(--fg)',
              }}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          >
            <option value="reach">{t.dirSortReach}</option>
            <option value="rank">{t.dirSortRank}</option>
            <option value="price_desc">{t.dirSortPriceDesc}</option>
            <option value="rating_asc">{t.dirSortRatingAsc}</option>
            <option value="reviews">{t.dirSortReviews}</option>
            <option value="updated">{t.dirSortUpdated}</option>
          </select>
        </div>
      </div>

      {/* Results Surface */}
      <div
        className="overflow-hidden rounded-2xl border"
        style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
      >
        {entries.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.dirEmpty}
          </div>
        ) : (
          <>
            {/* Desktop Clean Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                    <th className="py-3 pl-5 pr-2 font-medium w-14">#</th>
                    <th className="px-3 py-3 font-medium">{t.colApp}</th>
                    <th className="px-3 py-3 font-medium text-right">{t.colReach}</th>
                    <th className="px-3 py-3 font-medium text-right">{t.colPriceRange}</th>
                    <th className="px-3 py-3 font-medium text-right">{t.colRating}</th>
                    <th className="px-3 py-3 font-medium text-right">{t.colUpdated}</th>
                    <th className="py-3 pl-3 pr-5 font-medium text-right w-20">{t.colAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {entries.slice(0, 120).map((e) => {
                    const saved = savedSet.has(e.app.id);
                    const hasRating = e.app.rating !== null && e.app.ratingCount > 0;
                    const rowTags = getAppTags(e.app.id, 3);
                    const priceText =
                      e.avgPriceUsd === 0
                        ? '$0'
                        : e.minPriceUsd === e.maxPriceUsd
                          ? `$${e.avgPriceUsd.toFixed(2)}`
                          : `$${e.minPriceUsd.toFixed(2)} – $${e.maxPriceUsd.toFixed(2)}`;
                    return (
                      <tr
                        key={e.app.id}
                        className="transition-colors hover:bg-[var(--surface-muted)] cursor-pointer"
                        onClick={() => onSelectApp(e.app, countryFilter === 'all' ? e.countries[0] ?? null : countryFilter)}
                      >
                        <td className="py-3 pl-5 pr-2 font-mono-num font-bold" style={{ color: e.bestRank <= 3 ? 'var(--accent)' : 'var(--fg-muted)' }}>
                          #{e.bestRank}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <AppIcon name={e.app.name} src={e.app.icon} size="sm" />
                            <div className="min-w-0 space-y-0.5">
                              <div className="truncate font-semibold" style={{ color: 'var(--fg)' }}>
                                {e.app.name}
                              </div>
                              <div className="truncate" style={{ color: 'var(--fg-muted)' }}>
                                {e.app.developer} · {genreLabel(e.app.genreId, locale, e.app.genreName)}
                              </div>
                              {rowTags.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {rowTags.map((tag) => (
                                    <button
                                      key={tag.id}
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        onSelectTag?.(tag.id);
                                      }}
                                      className="rounded-md border px-1.5 py-0.5 text-[10px] leading-none transition-colors cursor-pointer hover:opacity-80"
                                      style={{
                                        borderColor: 'var(--border)',
                                        background: 'var(--surface-muted)',
                                        color: 'var(--fg-muted)',
                                      }}
                                    >
                                      {locale === 'zh' ? tag.labelZh : tag.labelEn}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap">
                          <span className="font-semibold" style={{ color: 'var(--fg)' }}>
                            {e.countryCount}
                          </span>
                          <span className="ml-1 opacity-55">
                            ({e.appearances.slice(0, 3).map((a) => a.countryCode).join('/')})
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num font-semibold whitespace-nowrap" style={{ color: 'var(--fg)' }}>
                          {priceText}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap">
                          {hasRating ? (
                            <span className="inline-flex items-center gap-1">
                              <Star className="h-3 w-3 fill-current" style={{ color: e.app.rating! < 4 ? 'var(--hot)' : 'var(--accent)' }} />
                              <span>{e.app.rating!.toFixed(1)}</span>
                              <span className="opacity-55">({formatCompactNumber(e.app.ratingCount)})</span>
                              <span className="text-[10px] opacity-55">{extractStorefrontCode(e.app.storeUrl) || ''}</span>
                            </span>
                          ) : e.app.hasLookup ? (
                            <span className="font-sans text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                              {t.ratingNoReviews}
                            </span>
                          ) : (
                            <span className="font-sans text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                              {t.ratingPending}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap" style={{ color: 'var(--fg-muted)' }}>
                          {e.app.updatedDate || '—'}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right" onClick={(ev) => ev.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onToggleSave(e.app.id)}
                            aria-label={saved ? t.savedApp : t.saveApp}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer"
                            style={{
                              borderColor: saved ? 'var(--accent)' : 'var(--border)',
                              color: saved ? 'var(--accent)' : 'var(--fg-muted)',
                              background: saved ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'transparent',
                            }}
                          >
                            <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border)' }}>
              {entries.slice(0, 80).map((e) => {
                const saved = savedSet.has(e.app.id);
                const hasRating = e.app.rating !== null && e.app.ratingCount > 0;
                const rowTags = getAppTags(e.app.id, 2);
                const ratingText = hasRating
                  ? `${e.app.rating!.toFixed(1)}★ (${formatCompactNumber(e.app.ratingCount)})`
                  : e.app.hasLookup
                    ? t.ratingNoReviews
                    : t.ratingPending;
                return (
                  <div
                    key={e.app.id}
                    className="flex items-start gap-3 p-3.5 cursor-pointer"
                    onClick={() => onSelectApp(e.app, countryFilter === 'all' ? e.countries[0] ?? null : countryFilter)}
                  >
                    <AppIcon name={e.app.name} src={e.app.icon} size="md" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                          #{e.bestRank} {e.app.name}
                        </span>
                        <span className="font-mono-num text-xs font-bold shrink-0" style={{ color: 'var(--accent)' }}>
                          {e.avgPriceUsd > 0 ? `$${e.avgPriceUsd.toFixed(2)}` : '$0'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
                        <span className="truncate">
                          {e.countryCount} {t.countriesLabel} ·{' '}
                          <span style={{ color: hasRating ? 'var(--fg-muted)' : 'var(--fg-subtle)' }}>
                            {ratingText}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onToggleSave(e.app.id);
                          }}
                          aria-label={saved ? t.savedApp : t.saveApp}
                          className="p-1 cursor-pointer shrink-0"
                          style={{ color: saved ? 'var(--accent)' : 'var(--fg-muted)' }}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                      {rowTags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {rowTags.map((tag) => (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                onSelectTag?.(tag.id);
                              }}
                              className="rounded-md border px-1.5 py-0.5 text-[10px] leading-none cursor-pointer"
                              style={{
                                borderColor: 'var(--border)',
                                background: 'var(--surface-muted)',
                                color: 'var(--fg-muted)',
                              }}
                            >
                              {locale === 'zh' ? tag.labelZh : tag.labelEn}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
        {t.dataDisclaimer}
      </p>
    </div>
  );
}
