import { Bookmark, Download, Star, Trash2 } from 'lucide-react';
import { formatCompactNumber, getAppAppearances } from '../lib/analytics';
import { COPY, genreLabel } from '../lib/i18n';
import type { AppMeta, GlobalSnapshot, Locale } from '../types';
import { AppIcon } from './AppIcon';

interface SavedViewProps {
  snapshot: GlobalSnapshot;
  savedIds: string[];
  locale: Locale;
  onToggleSave: (id: string) => void;
  onClearSaved: () => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
  onGoGlobe: () => void;
}

export function SavedView({
  snapshot,
  savedIds,
  locale,
  onToggleSave,
  onClearSaved,
  onSelectApp,
  onGoGlobe,
}: SavedViewProps) {
  const t = COPY[locale];
  const items = savedIds
    .map((id) => snapshot.apps[id])
    .filter((a): a is AppMeta => Boolean(a));

  const handleExport = () => {
    const payload = items.map((app) => ({
      ...app,
      appearances: getAppAppearances(snapshot, app.id),
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paidapphunt-saved-${snapshot.fetchedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.savedTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.savedSubtitle}
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
            >
              <Download className="h-3.5 w-3.5" />
              {t.exportJson}
            </button>
            <button
              type="button"
              onClick={onClearSaved}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--bad)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.clearSaved}
            </button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div
          className="rounded-2xl border p-12 text-center space-y-4"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <Bookmark className="mx-auto h-7 w-7 opacity-40" />
          <p className="mx-auto max-w-sm text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.savedEmpty}
          </p>
          <button
            type="button"
            onClick={onGoGlobe}
            className="rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {t.savedGoGlobe}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((app) => {
            const apps = getAppAppearances(snapshot, app.id);
            const best = apps[0];
            const marketCount = new Set(apps.map((a) => a.countryKey)).size;
            return (
              <div
                key={app.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border p-4 cursor-pointer transition-colors hover:opacity-95"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                onClick={() => onSelectApp(app, best?.countryKey ?? null)}
              >
                <div className="flex items-start gap-3">
                  <AppIcon name={app.name} src={app.icon} size="md" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-bold" style={{ color: 'var(--fg)' }}>
                      {app.name}
                    </h2>
                    <p className="truncate text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                      {app.developer} · {genreLabel(app.genreId, locale, app.genreName)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-bold" style={{ color: 'var(--accent)' }}>
                    {app.usFormattedPrice || '—'}
                  </span>
                  <span className="inline-flex items-center gap-1" style={{ color: 'var(--fg-muted)' }}>
                    <Star className="h-3 w-3 fill-current" style={{ color: 'var(--accent)' }} />
                    {app.rating ?? '—'} ({formatCompactNumber(app.ratingCount)})
                  </span>
                  <span style={{ color: 'var(--fg-muted)' }}>
                    {marketCount} {t.countriesLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                  <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {app.updatedDate || '—'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSave(app.id);
                    }}
                    className="font-medium cursor-pointer"
                    style={{ color: 'var(--bad)' }}
                  >
                    {t.remove}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
