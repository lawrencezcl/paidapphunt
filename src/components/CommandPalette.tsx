import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COPY } from '../lib/i18n';
import type { AppMeta, GlobalSnapshot, Locale } from '../types';
import { AppIcon } from './AppIcon';

interface CommandPaletteProps {
  open: boolean;
  snapshot: GlobalSnapshot;
  locale: Locale;
  onClose: () => void;
  onPickCountry: (countryKey: string) => void;
  onPickApp: (app: AppMeta) => void;
}

export function CommandPalette({
  open,
  snapshot,
  locale,
  onClose,
  onPickCountry,
  onPickApp,
}: CommandPaletteProps) {
  const t = COPY[locale];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setQuery('');
      if (!dialog.open) dialog.showModal();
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
    const q = query.trim().toLowerCase();
    const countries = Object.entries(snapshot.markets)
      .filter(([, m]) => !q || `${m.code} ${m.zh} ${m.en}`.toLowerCase().includes(q))
      .slice(0, q ? 8 : 6);
    const apps = Object.values(snapshot.apps)
      .filter((a) => !q || `${a.name} ${a.developer} ${a.id}`.toLowerCase().includes(q))
      .sort((a, b) => b.ratingCount - a.ratingCount)
      .slice(0, q ? 10 : 6);
    return { countries, apps };
  }, [query, snapshot]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-label={t.cmdTitle}
      onClose={onClose}
      className="cmd-dialog"
    >
      <div className="flex flex-col max-h-[72dvh]">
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
                {results.countries.map(([key, m]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      onPickCountry(key);
                      dialogRef.current?.close();
                    }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer"
                    style={{ background: 'var(--surface-muted)', color: 'var(--fg)' }}
                  >
                    <span className="font-mono-num font-bold" style={{ color: 'var(--accent)' }}>
                      {m.code}
                    </span>
                    <span className="truncate">{locale === 'zh' ? m.zh : m.en}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.apps.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                {t.cmdApps}
              </div>
              {results.apps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    onPickApp(app);
                    dialogRef.current?.close();
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer hover:opacity-85"
                  style={{ color: 'var(--fg)' }}
                >
                  <AppIcon name={app.name} src={app.icon} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{app.name}</div>
                    <div className="truncate" style={{ color: 'var(--fg-muted)' }}>
                      {app.developer}
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0" style={{ color: 'var(--fg-muted)' }}>
                    {app.usFormattedPrice || '—'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.countries.length === 0 && results.apps.length === 0 && (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>
              {t.cmdEmpty}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
