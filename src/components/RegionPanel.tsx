import { ArrowRight, Grid2x2, List as ListIcon, Star } from 'lucide-react';
import { useState } from 'react';
import type { MarketMetrics } from '../lib/analytics';
import { formatLocalPrice, ratingSourceLabel } from '../lib/currency';
import { COPY, genreLabel } from '../lib/i18n';
import type { AppMeta, GlobalSnapshot, Locale } from '../types';
import { AppIcon } from './AppIcon';

interface RegionPanelProps {
  snapshot: GlobalSnapshot;
  metric: MarketMetrics;
  locale: Locale;
  onSelectApp: (app: AppMeta, contextCountryKey: string, chartKey: string) => void;
  onExploreMarket: (countryKey: string) => void;
}

export function RegionPanel({
  snapshot,
  metric,
  locale,
  onSelectApp,
  onExploreMarket,
}: RegionPanelProps) {
  const t = COPY[locale];
  const [mode, setMode] = useState<'icons' | 'list'>('icons');
  const m = metric.market;
  const rows = metric.rows;
  const top10 = rows.slice(0, 10);

  return (
    <aside className="glass-panel flex flex-col rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--border)' }}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="rounded-md px-1.5 py-0.5 font-mono-num text-xs font-bold"
              style={{
                background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
                color: 'var(--accent)',
              }}
            >
              {m.code}
            </span>
            <h2 className="truncate text-base font-bold" style={{ color: 'var(--fg)' }}>
              {locale === 'zh' ? m.zh : m.en}
            </h2>
          </div>
          <p className="mt-0.5 text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
            {snapshot.fetchedDate} · {m.cur} · {genreLabel(metric.chartKey.split(':')[1] ?? 'all', locale)}
          </p>
        </div>

        <div className="text-right shrink-0">
          {metric.chartKey.startsWith('grossing:') ? (
            <>
              <div className="text-sm font-bold" style={{ color: 'var(--accent)' }}>
                {locale === 'zh' ? '内购为主' : 'IAP-led'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                {locale === 'zh' ? '非买断单价口径' : 'In-app purchases'}
              </div>
            </>
          ) : metric.chartKey.startsWith('free:') ? (
            <>
              <div className="text-sm font-bold" style={{ color: 'var(--good)' }}>
                {locale === 'zh' ? '免费' : 'Free'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                {locale === 'zh' ? '免费下载榜' : 'Top Free chart'}
              </div>
            </>
          ) : (
            <>
              <div className="font-mono-num text-lg font-bold" style={{ color: 'var(--accent)' }}>
                {metric.avgUsd > 0 ? `$${metric.avgUsd.toFixed(2)}` : '—'}
              </div>
              <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                {t.avgPrice}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 3 Honest Real KPIs */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-xl p-2.5" style={{ background: 'var(--surface-muted)' }}>
          <div style={{ color: 'var(--fg-muted)' }}>{t.avgRating}</div>
          <div className="mt-1 flex items-center gap-1 font-mono-num text-sm font-semibold">
            {metric.avgRating !== null ? (
              <>
                <Star className="h-3.5 w-3.5 fill-current" style={{ color: 'var(--accent)' }} />
                {metric.avgRating.toFixed(2)}
              </>
            ) : (
              '—'
            )}
          </div>
        </div>

        <div className="rounded-xl p-2.5" style={{ background: 'var(--surface-muted)' }}>
          <div style={{ color: 'var(--fg-muted)' }}>{t.globalHits}</div>
          <div className="mt-1 font-mono-num text-sm font-semibold">
            {metric.globalHitCount}
            <span className="text-xs font-normal opacity-60"> / {rows.length}</span>
          </div>
        </div>

        <div className="rounded-xl p-2.5" style={{ background: 'var(--surface-muted)' }}>
          <div style={{ color: 'var(--fg-muted)' }}>
            {metric.chartKey.startsWith('grossing:')
              ? (locale === 'zh' ? '商业模式' : 'Model')
              : (locale === 'zh' ? '最高价' : 'Peak')}
          </div>
          <div className="mt-1 font-mono-num text-sm font-semibold">
            {metric.chartKey.startsWith('grossing:')
              ? (locale === 'zh' ? '内购/订阅' : 'IAP/Sub')
              : metric.maxUsd > 0
                ? `$${metric.maxUsd.toFixed(1)}`
                : '—'}
          </div>
        </div>
      </div>

      {/* Honest fallback indicator if niche category wasn't collected for this minor market */}
      {metric.isFallback && (
        <div
          className="rounded-xl border px-3 py-2 text-xs"
          style={{
            borderColor: 'color-mix(in srgb, var(--cool) 30%, transparent)',
            background: 'color-mix(in srgb, var(--cool) 10%, transparent)',
            color: 'var(--fg)',
          }}
        >
          {t.fallbackNote}{' '}
          <strong>
            {metric.chartKey.startsWith('grossing')
              ? locale === 'zh' ? '内购畅销总榜' : 'Top Grossing'
              : metric.chartKey.startsWith('free')
                ? locale === 'zh' ? '免费总榜' : 'Top Free'
                : locale === 'zh' ? '全品类买断总榜' : 'Overall Top Paid'}
          </strong>
        </div>
      )}

      {/* Icon Wall / List Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>
            {t.top10Title}
          </div>
          <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {t.top10Hint}
          </div>
        </div>

        <div className="inline-flex rounded-lg p-0.5 shrink-0" style={{ background: 'var(--surface-muted)' }}>
          <button
            type="button"
            onClick={() => setMode('icons')}
            aria-label={t.viewIcons}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium cursor-pointer"
            style={{
              background: mode === 'icons' ? 'var(--surface-solid)' : 'transparent',
              color: mode === 'icons' ? 'var(--fg)' : 'var(--fg-muted)',
            }}
          >
            <Grid2x2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMode('list')}
            aria-label={t.viewList}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium cursor-pointer"
            style={{
              background: mode === 'list' ? 'var(--surface-solid)' : 'transparent',
              color: mode === 'list' ? 'var(--fg)' : 'var(--fg-muted)',
            }}
          >
            <ListIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div
          className="rounded-xl p-5 text-center text-xs leading-relaxed"
          style={{ background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
        >
          {t.chartEmpty}
        </div>
      ) : mode === 'icons' ? (
        /* Big-Screen TOP 10 OFFICIAL APP ICON WALL */
        <div className="grid grid-cols-5 gap-2">
          {top10.map((row) => {
            const app = snapshot.apps[row.id];
            if (!app) return null;
            const hasRating = app.rating !== null && app.ratingCount > 0;
            const ratingText = hasRating
              ? `${app.rating!.toFixed(1)}★`
              : app.hasLookup
                ? t.ratingNoReviews
                : t.ratingPending;
            const localPrice = formatLocalPrice(row.p, row.cur || m.cur);
            const ratingTitle = hasRating ? ` · ${ratingSourceLabel(app.storeUrl, locale)}` : '';
            return (
              <button
                key={`${metric.chartKey}-${row.id}`}
                type="button"
                onClick={() => onSelectApp(app, m.code.toLowerCase(), metric.chartKey)}
                title={`#${row.r} ${app.name} · ${localPrice} · ${ratingText}${ratingTitle}`}
                className="group flex flex-col items-center gap-1 rounded-xl p-1.5 transition-transform hover:-translate-y-0.5 cursor-pointer"
                style={{ background: 'var(--surface-muted)' }}
              >
                <div className="relative">
                  <AppIcon name={app.name} src={app.icon} size="md" />
                  <span
                    className="absolute -top-1.5 -left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-mono-num font-bold shadow-sm border"
                    style={{
                      background: 'var(--surface-solid)',
                      borderColor: 'var(--border-strong)',
                      color: row.r <= 3 ? 'var(--accent)' : 'var(--fg-muted)',
                    }}
                  >
                    {row.r}
                  </span>
                </div>
                <span
                  className="w-full truncate text-center text-[11px] font-medium leading-tight"
                  style={{ color: 'var(--fg)' }}
                >
                  {app.name}
                </span>
                <span
                  className="w-full truncate text-center text-[10px] font-mono-num leading-none"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  {localPrice || (row.usd > 0 ? `$${row.usd}` : 'Free')}
                </span>
                <span
                  className="w-full truncate text-center text-[9.5px] leading-none"
                  style={{ color: hasRating ? 'var(--fg-muted)' : 'var(--fg-subtle)' }}
                >
                  {ratingText}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="max-h-[300px] space-y-1 overflow-y-auto pr-1">
          {rows.map((row) => {
            const app = snapshot.apps[row.id];
            if (!app) return null;
            return (
              <button
                key={`${metric.chartKey}-${row.id}`}
                type="button"
                onClick={() => onSelectApp(app, m.code.toLowerCase(), metric.chartKey)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors cursor-pointer hover:opacity-90"
                style={{ background: 'var(--surface-muted)' }}
              >
                <span
                  className="w-5 shrink-0 text-center font-mono-num text-xs font-bold"
                  style={{ color: row.r <= 3 ? 'var(--accent)' : 'var(--fg-muted)' }}
                >
                  {row.r}
                </span>
                <AppIcon name={app.name} src={app.icon} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                    {app.name}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                    {app.rating !== null && app.ratingCount > 0 ? (
                      <span>{app.rating.toFixed(1)}★</span>
                    ) : app.hasLookup ? (
                      <span style={{ color: 'var(--fg-subtle)' }}>{t.ratingNoReviews}</span>
                    ) : (
                      <span style={{ color: 'var(--fg-subtle)' }}>{t.ratingPending}</span>
                    )}
                    {row.d === 'new' && (
                      <span className="font-semibold" style={{ color: 'var(--cool)' }}>
                        {t.newEntry}
                      </span>
                    )}
                    {typeof row.d === 'number' && row.d > 0 && (
                      <span className="font-mono-num" style={{ color: 'var(--good)' }}>
                        ↑{row.d}
                      </span>
                    )}
                    {typeof row.d === 'number' && row.d < 0 && (
                      <span className="font-mono-num" style={{ color: 'var(--bad)' }}>
                        ↓{Math.abs(row.d)}
                      </span>
                    )}
                  </div>
                </div>
                <span className="shrink-0 font-mono-num text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                  {formatLocalPrice(row.p, row.cur || m.cur)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Primary Action */}
      <button
        type="button"
        onClick={() => onExploreMarket(m.code.toLowerCase())}
        className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
        style={{ background: 'var(--fg)', color: 'var(--bg)' }}
      >
        {t.exploreMarket}
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </aside>
  );
}
