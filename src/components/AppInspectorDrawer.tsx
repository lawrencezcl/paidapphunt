import {
  ArrowRight,
  Bookmark,
  ExternalLink,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { COPY, type Locale } from '../lib/i18n';
import {
  ALLOWED_COUNTRIES,
  COUNTRY_META,
  estimateMonthlyRevenueRange,
  formatCompactNumber,
  formatFileSize,
  isSafeHttpUrl,
} from '../lib/radar';
import type { AppRecord, CountryCode } from '../types/radar';
import { AppIcon } from './AppIcon';

export interface InspectorAppContext {
  app: AppRecord;
  country: CountryCode;
  rank: number;
  price: number;
  currency: string;
  formattedPrice: string;
  crossRegionRanks: Partial<Record<CountryCode, number>>;
  arbitrageSignal: string | null;
}

interface AppInspectorDrawerProps {
  item: InspectorAppContext | null;
  locale: Locale;
  isSaved: boolean;
  onToggleSave: (appId: string) => void;
  onClose: () => void;
  onOpenTeardown: (slug: string) => void;
  onOpenAnalyze: (storeId: string, country: CountryCode) => void;
}

export function AppInspectorDrawer({
  item,
  locale,
  isSaved,
  onToggleSave,
  onClose,
  onOpenTeardown,
  onOpenAnalyze,
}: AppInspectorDrawerProps) {
  const t = COPY[locale];
  const [zoomedShot, setZoomedShot] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setZoomedShot(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedShot) {
          setZoomedShot(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, zoomedShot, onClose]);

  if (!item) return null;

  const { app } = item;
  const revenue = estimateMonthlyRevenueRange({
    rank: item.rank,
    price: item.price,
    currency: item.currency,
    monetizationType: app.monetizationType,
    ratingCount: app.ratingCount,
    country: item.country,
  });

  const backendLabel =
    app.backendDependency === 'local_only'
      ? 'Local-Only ($0 backend)'
      : app.backendDependency === 'light_cloud'
        ? 'Light Cloud'
        : 'Heavy Backend';

  const monetizationLabel =
    app.monetizationType === 'paid_upfront'
      ? 'Paid Upfront'
      : app.monetizationType === 'subscription'
        ? 'Subscription'
        : 'Freemium IAP';

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick peek ${app.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <div className="flex items-center gap-3.5 min-w-0">
            <AppIcon
              name={app.name}
              iconUrl={app.iconUrl}
              accent={app.iconAccent}
              size="lg"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  {app.platform === 'android' ? 'AOS' : 'iOS'}
                </span>{' '}
                · {app.developer} · {app.primaryGenre} · ID{' '}
                <span className="font-mono">{app.storeId}</span>
              </p>
              <h2 className="mt-0.5 truncate text-lg font-extrabold tracking-tight text-slate-950 dark:text-white">
                {app.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {COUNTRY_META[item.country].code}{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  #{item.rank}
                </span>{' '}
                · {app.averageRating.toFixed(1)} ★ ({formatCompactNumber(app.ratingCount)}) ·{' '}
                {formatFileSize(app.fileSizeBytes)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSave(app.id)}
              aria-pressed={isSaved}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                isSaved
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} />
              {isSaved ? t.savedIdea : t.saveIdea}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close app inspector"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Commercial & Build Strip */}
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
            <div className="bg-white p-3.5 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {COUNTRY_META[item.country].code} Price
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
                {item.formattedPrice}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {monetizationLabel}
              </p>
            </div>

            <div className="bg-white p-3.5 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Est. Net Rev
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {revenue.label}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Modeled from rank
              </p>
            </div>

            <div className="bg-white p-3.5 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Solo Build
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
                {app.soloBuildDifficulty}/10 · {app.estimatedMvpWeeks}w
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                {backendLabel}
              </p>
            </div>
          </div>

          {/* Official App Store Screenshots */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {app.platform === 'android'
                  ? `Official Google Play Screens (${app.screenshots.length})`
                  : `Official App Store Screens (${app.screenshots.length})`}
              </h3>
              <span className="text-[11px] text-slate-400">Click screen to inspect</span>
            </div>
            {app.screenshots.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {app.screenshots.slice(0, 4).map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setZoomedShot(url)}
                    className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-100 transition-all hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="aspect-[9/16] w-full overflow-hidden">
                      <img
                        src={url}
                        alt={`${app.name} official App Store screenshot ${idx + 1}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No cached screenshots yet. Run a live AI teardown or refresh screenshots in Admin Studio.
              </p>
            )}
          </section>

          {/* 6-Country Coverage Mini-Matrix */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                6-Storefront Presence &amp; Arbitrage
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {Object.keys(item.crossRegionRanks).length}/6 charted
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {ALLOWED_COUNTRIES.map((code) => {
                const rank = item.crossRegionRanks[code];
                const ranked = typeof rank === 'number';
                return (
                  <div
                    key={code}
                    className={`rounded-lg border px-2.5 py-2 text-center ${
                      ranked
                        ? 'border-blue-200 bg-blue-50/70 dark:border-blue-900/60 dark:bg-blue-950/30'
                        : 'border-dashed border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/50'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {COUNTRY_META[code].code}
                    </p>
                    <p
                      className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                        ranked
                          ? 'text-slate-950 dark:text-white'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {ranked ? `#${rank}` : 'Gap'}
                    </p>
                  </div>
                );
              })}
            </div>
            {item.arbitrageSignal && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Arbitrage window: {item.arbitrageSignal}
              </p>
            )}
          </section>

          {/* Release Metadata */}
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 px-4 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">First Released</dt>
              <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {app.releaseDate || '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Last Updated</dt>
              <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {app.currentVersionReleaseDate || '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">
                {app.platform === 'android' ? 'Package ID' : 'Bundle ID'}
              </dt>
              <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {app.bundleId}
              </dd>
            </div>
          </dl>
        </div>

        {/* Sticky Drawer Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/80">
          {isSafeHttpUrl(app.storeUrl) ? (
            <a
              href={app.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {app.platform === 'android' ? t.storePlay : t.storeApple}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span />
          )}

          {app.hasTeardown && app.teardownSlug ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTeardown(app.teardownSlug!);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {t.readTeardown}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAnalyze(app.storeId, item.country);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.generateTeardown}
            </button>
          )}
        </div>
      </div>

      {/* Inline Zoomed Screen Lightbox */}
      {zoomedShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-6"
          onClick={() => setZoomedShot(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedShot(null)}
            aria-label="Close zoomed screenshot"
            className="absolute right-5 top-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomedShot}
            alt={`${app.name} zoomed App Store screenshot`}
            referrerPolicy="no-referrer"
            className="max-h-[85vh] w-auto rounded-2xl border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
