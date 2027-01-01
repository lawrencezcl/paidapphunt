import { Bookmark, ExternalLink, Newspaper, Rocket, Star, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCompactNumber, getAppAppearances } from '../lib/analytics';
import { formatAppHeadlinePrice, formatLocalPrice, ratingSourceLabel } from '../lib/currency';
import { COPY, genreLabel } from '../lib/i18n';
import { submitEnabled } from '../lib/monetize';
import { getCategoryPriceComparison } from '../lib/opportunities';
import type { AppMeta, GlobalSnapshot, Locale, TagMeta, TagsPayload } from '../types';
import { AppIcon } from './AppIcon';

interface AppDetailDialogProps {
  app: AppMeta | null;
  contextCountryKey: string | null;
  snapshot: GlobalSnapshot;
  locale: Locale;
  isSaved: boolean;
  tagsPayload?: TagsPayload | null;
  teardownSlug?: string | null;
  onToggleSave: (id: string) => void;
  onFlyToCountry: (countryKey: string) => void;
  onSelectTag?: (tagId: string) => void;
  onOpenTeardown?: (slug: string) => void;
  onOpenSubmit?: () => void;
  onClose: () => void;
}

type AppExtra = { s: string[]; desc: string };
const detailsCache = new Map<string, AppExtra>();
const GENRE_PPP_SLUG: Record<string, string> = {
  '6007': 'productivity',
  '6002': 'utilities',
  '6008': 'photo-video',
  '6013': 'health-fitness',
  '6000': 'business',
  '6015': 'finance',
  '6011': 'music',
  '6017': 'education',
  '6014': 'games',
  '6016': 'entertainment',
  '6012': 'lifestyle',
  '6018': 'books',
  '6005': 'social-networking',
  '6001': 'weather',
};

async function fetchLiveDetail(
  appId: string,
  countryKey: string | null,
): Promise<AppExtra | null> {
  const cc = countryKey || 'us';
  const cacheKey = `${appId}:${cc}`;
  const hit = detailsCache.get(cacheKey);
  if (hit) return hit;

  try {
    const r = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(appId)}&country=${encodeURIComponent(cc)}`,
    );
    if (!r.ok) return null;
    const j = await r.json();
    const item = j?.results?.[0];
    if (!item) return null;
    const parsed: AppExtra = {
      s: Array.isArray(item.screenshotUrls) ? item.screenshotUrls.slice(0, 5) : [],
      desc: String(item.description || '').replace(/\s+/g, ' ').trim().slice(0, 420),
    };
    detailsCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function AppDetailDialog({
  app,
  contextCountryKey,
  snapshot,
  locale,
  isSaved,
  tagsPayload,
  teardownSlug,
  onToggleSave,
  onFlyToCountry,
  onSelectTag,
  onOpenTeardown,
  onOpenSubmit,
  onClose,
}: AppDetailDialogProps) {
  const t = COPY[locale];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [extra, setExtra] = useState<AppExtra | null>(null);
  const [zoomShot, setZoomShot] = useState<string | null>(null);

  // Sync native <dialog> showModal() / close() strictly per Modern Web Guidance
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    let active = true;
    if (app) {
      setZoomShot(null);
      setExtra(null);
      if (!dialog.open) dialog.showModal();
      fetchLiveDetail(app.id, contextCountryKey).then((live) => {
        if (active && live) setExtra(live);
      });
    } else if (dialog.open) {
      dialog.close();
    }
    return () => {
      active = false;
    };
  }, [app, contextCountryKey]);

  // Safari fallback for <dialog closedby="any"> light-dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const appearances = useMemo(
    () => (app ? getAppAppearances(snapshot, app.id) : []),
    [snapshot, app],
  );

  // Unique markets where app ranks (keep best rank per country for footprint badges)
  const bestByCountry = useMemo(() => {
    const map = new Map<string, (typeof appearances)[number]>();
    for (const a of appearances) {
      const cur = map.get(a.countryKey);
      if (!cur || a.rank < cur.rank) map.set(a.countryKey, a);
    }
    return [...map.values()].sort((a, b) => a.rank - b.rank || a.countryCode.localeCompare(b.countryCode));
  }, [appearances]);

  const contextEntry = contextCountryKey
    ? bestByCountry.find((a) => a.countryKey === contextCountryKey) ?? bestByCountry[0]
    : bestByCountry[0];

  const shots = extra?.s?.length ? extra.s : app?.screenshots ?? [];
  const description = extra?.desc || app?.description || '';

  const appTagMetas = useMemo<TagMeta[]>(() => {
    if (!app || !tagsPayload) return [];
    const ids = tagsPayload.appTags?.[app.id];
    if (!ids?.length) return [];
    const byId = new Map(tagsPayload.tags.map((tag) => [tag.id, tag]));
    return ids.map((id) => byId.get(id)).filter((m): m is TagMeta => Boolean(m));
  }, [app, tagsPayload]);

  const hasRating = app ? app.rating !== null && app.ratingCount > 0 : false;
  const medianCmp = useMemo(
    () => (app ? getCategoryPriceComparison(snapshot, app) : null),
    [snapshot, app],
  );

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="app-detail-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="app-dialog"
    >
      {app && (
        <div className="max-h-[calc(100dvh-32px)] overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-3.5 min-w-0">
              <AppIcon name={app.name} src={app.icon} size="lg" />
              <div className="min-w-0">
                <h1 id="app-detail-title" className="text-base sm:text-lg font-bold leading-snug" style={{ color: 'var(--fg)' }}>
                  {app.name}
                </h1>
                <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--fg-muted)' }}>
                  {app.developer} · {genreLabel(app.genreId, locale, app.genreName)}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={t.close}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Core Honest Store Specs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
              <div style={{ color: 'var(--fg-muted)' }}>{t.detailLocalPrice}</div>
              <div className="mt-1 font-mono-num text-base font-bold">
                {contextEntry
                  ? formatLocalPrice(contextEntry.priceLabel, snapshot.markets[contextEntry.countryKey]?.cur)
                  : formatAppHeadlinePrice(app)}
              </div>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
              <div style={{ color: 'var(--fg-muted)' }}>{t.detailUsPrice}</div>
              <div className="mt-1 font-mono-num text-base font-bold">
                {formatAppHeadlinePrice(app)}
              </div>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
              <div style={{ color: 'var(--fg-muted)' }}>
                {t.detailRating}
                {hasRating && (
                  <span className="ml-1 text-[10px] opacity-75">· {ratingSourceLabel(app.storeUrl, locale)}</span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1 font-mono-num text-base font-bold min-h-[24px]">
                {hasRating ? (
                  <>
                    <Star className="h-4 w-4 fill-current" style={{ color: 'var(--accent)' }} />
                    {app.rating!.toFixed(1)}
                  </>
                ) : app.hasLookup ? (
                  <span className="font-sans text-xs font-medium" style={{ color: 'var(--fg-subtle)' }}>
                    {t.ratingNoReviews}
                  </span>
                ) : (
                  <span className="font-sans text-xs font-medium" style={{ color: 'var(--fg-subtle)' }}>
                    {t.ratingPending}
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
              <div style={{ color: 'var(--fg-muted)' }}>{t.detailReviews}</div>
              <div className="mt-1 font-mono-num text-base font-bold min-h-[24px] flex items-center">
                {hasRating ? (
                  <>
                    {formatCompactNumber(app.ratingCount)}
                    {app.ratingDelta !== null && app.ratingDelta > 0 && (
                      <span className="ml-1 text-xs font-semibold" style={{ color: 'var(--good)' }}>
                        +{app.ratingDelta}
                      </span>
                    )}
                  </>
                ) : app.hasLookup ? (
                  <span className="font-mono-num text-xs font-medium" style={{ color: 'var(--fg-subtle)' }}>
                    0
                  </span>
                ) : (
                  <span className="font-sans text-xs font-medium" style={{ color: 'var(--fg-subtle)' }}>
                    {t.ratingPending}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Category Top 20 Median Price Comparison (PAH-R10) */}
          {medianCmp && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-mono-num"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
            >
              <span>
                {locale === 'zh' ? (
                  <>
                    美区同品类 Top 20 中位价 <strong style={{ color: 'var(--fg)' }}>${medianCmp.medianUsd.toFixed(2)}</strong>
                    ，此 App <strong style={{ color: 'var(--accent)' }}>${medianCmp.appUsd.toFixed(2)}</strong>（
                    {medianCmp.diffPct === 0
                      ? '与中位价持平'
                      : medianCmp.diffPct > 0
                        ? `高于中位 ${medianCmp.diffPct}%`
                        : `低于中位 ${Math.abs(medianCmp.diffPct)}%`}
                    ）
                  </>
                ) : (
                  <>
                    US category Top 20 median <strong style={{ color: 'var(--fg)' }}>${medianCmp.medianUsd.toFixed(2)}</strong>
                    {' · '}this app <strong style={{ color: 'var(--accent)' }}>${medianCmp.appUsd.toFixed(2)}</strong> (
                    {medianCmp.diffPct === 0
                      ? 'at median'
                      : medianCmp.diffPct > 0
                        ? `+${medianCmp.diffPct}% vs median`
                        : `${medianCmp.diffPct}% vs median`}
                    )
                  </>
                )}
              </span>
              {GENRE_PPP_SLUG[app.genreId] && app.usPrice > 0 && (
                <a
                  href={`/ppp/${GENRE_PPP_SLUG[app.genreId]}/?price=${app.usPrice.toFixed(2)}`}
                  className="font-sans font-semibold underline whitespace-nowrap hover:opacity-80"
                  style={{ color: 'var(--cool)' }}
                >
                  {locale === 'zh' ? '40 国 PPP 模拟 →' : '40-Country PPP →'}
                </a>
              )}
            </div>
          )}

          {/* Secondary Specs Row */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
            {app.sizeMb !== null && (
              <span>
                {t.detailSize}: <strong style={{ color: 'var(--fg)' }}>{app.sizeMb} MB</strong>
              </span>
            )}
            {app.version && (
              <span>
                {t.detailVersion}: <strong style={{ color: 'var(--fg)' }}>{app.version}</strong>
              </span>
            )}
            {app.updatedDate && (
              <span>
                {t.detailUpdated}: <strong style={{ color: 'var(--fg)' }}>{app.updatedDate}</strong>
              </span>
            )}
            {app.releaseDate && (
              <span>
                {t.detailReleased}: <strong style={{ color: 'var(--fg)' }}>{app.releaseDate}</strong>
              </span>
            )}
          </div>

          {/* Clickable Tag Chips */}
          {appTagMetas.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                {t.tagsLabel}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {appTagMetas.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      onSelectTag?.(tag.id);
                      dialogRef.current?.close();
                    }}
                    className="inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer hover:opacity-80"
                    style={{
                      borderColor: 'var(--border)',
                      background: 'var(--surface-muted)',
                      color: 'var(--fg)',
                    }}
                  >
                    {locale === 'zh' ? tag.labelZh : tag.labelEn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Deep Teardown Callout (when article exists for this app) */}
          {teardownSlug && onOpenTeardown && (
            <button
              type="button"
              onClick={() => {
                onOpenTeardown(teardownSlug);
                dialogRef.current?.close();
              }}
              className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs font-semibold transition-opacity cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'color-mix(in srgb, var(--cool) 38%, transparent)',
                background: 'color-mix(in srgb, var(--cool) 10%, transparent)',
                color: 'var(--cool)',
              }}
            >
              <span className="inline-flex items-center gap-2">
                <Newspaper className="h-4 w-4 shrink-0" />
                {t.teardownOpenArticle}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}

          {/* Official Screenshots */}
          {shots.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                {t.detailScreenshots}
              </h2>
              <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
                {shots.map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setZoomShot(zoomShot === url ? null : url)}
                    className="shrink-0 snap-start overflow-hidden rounded-xl border cursor-pointer"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <img
                      src={url}
                      alt={`${app.name} screenshot ${idx + 1}`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className={`object-cover transition-all ${
                        zoomShot === url ? 'h-80 w-auto' : 'h-48 w-auto'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Global Top-Chart Footprint (click to fly globe!) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <h2 className="font-semibold" style={{ color: 'var(--fg)' }}>
                {t.detailFootprint} ({bestByCountry.length}/{snapshot.countryCount})
              </h2>
              <div className="flex items-center gap-3">
                <span style={{ color: 'var(--fg-muted)' }}>{t.detailFootprintHint}</span>
                {contextEntry && (
                  <a
                    href={`/rankings/${contextEntry.countryKey}/`}
                    className="font-medium underline whitespace-nowrap hover:opacity-80"
                    style={{ color: 'var(--cool)' }}
                  >
                    {locale === 'zh' ? `${contextEntry.countryCode} Top 500 →` : `${contextEntry.countryCode} Top 500 →`}
                  </a>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {bestByCountry.map((entry) => (
                <button
                  key={entry.countryKey}
                  type="button"
                  onClick={() => {
                    onFlyToCountry(entry.countryKey);
                    dialogRef.current?.close();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono-num transition-colors cursor-pointer hover:opacity-80"
                  style={{
                    borderColor: 'var(--border)',
                    background: 'var(--surface-muted)',
                    color: 'var(--fg)',
                  }}
                >
                  <span className="font-bold">{entry.countryCode}</span>
                  <span style={{ color: 'var(--accent)' }}>#{entry.rank}</span>
                  <span style={{ color: 'var(--fg-muted)' }}>
                    {formatLocalPrice(entry.priceLabel, snapshot.markets[entry.countryKey]?.cur)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Store description excerpt */}
          {description && (
            <div className="space-y-1.5">
              <h2 className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                {t.detailDesc}
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {description}
                {description.length >= 415 ? '…' : ''}
              </p>
            </div>
          )}

          {/* Feature your app (monetization touchpoint, PAH-04 v2) */}
          {submitEnabled() && onOpenSubmit && (
            <button
              type="button"
              onClick={() => {
                onOpenSubmit();
                dialogRef.current?.close();
              }}
              className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs transition-opacity cursor-pointer hover:opacity-85"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
              }}
            >
              <span className="text-left leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {t.detailFeatureYourApp}
              </span>
              <span
                className="inline-flex shrink-0 items-center gap-1.5 font-semibold whitespace-nowrap"
                style={{ color: 'var(--accent)' }}
              >
                <Rocket className="h-3.5 w-3.5" />
                {t.detailFeatureCta}
              </span>
            </button>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={() => onToggleSave(app.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: isSaved ? 'var(--accent)' : 'var(--border-strong)',
                background: isSaved ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'transparent',
                color: isSaved ? 'var(--accent)' : 'var(--fg)',
              }}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
              {isSaved ? t.savedApp : t.saveApp}
            </button>

            <a
              href={app.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {t.detailOpenStore}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}
    </dialog>
  );
}
