import { CheckCircle2, Clock, RefreshCw, TrendingUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { computeNextDailySyncUtc, formatCountdownMs } from '../lib/analytics';
import { COPY } from '../lib/i18n';
import type { GlobalSnapshot, Locale, SyncHistoryEntry } from '../types';

interface SyncStatusDialogProps {
  open: boolean;
  snapshot: GlobalSnapshot;
  history: SyncHistoryEntry[];
  selectedCountryKey: string;
  locale: Locale;
  liveUpdatedLabel: string | null;
  onClose: () => void;
  onCheckLatestSnapshot: () => Promise<'updated' | 'same' | 'error'>;
  onLiveRefreshCountry: (countryKey: string) => Promise<boolean>;
}

function formatUtcShort(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 16).replace('T', ' ');
  const d = new Date(ms);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${mm}-${dd} ${hh}:${mi} UTC`;
}

export function SyncStatusDialog({
  open,
  snapshot,
  history,
  selectedCountryKey,
  locale,
  liveUpdatedLabel,
  onClose,
  onCheckLatestSnapshot,
  onLiveRefreshCountry,
}: SyncStatusDialogProps) {
  const t = COPY[locale];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState<'snapshot' | 'live' | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'good' | 'muted' | 'bad'; text: string } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setFeedback(null);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Live 1-second countdown only while dialog is open
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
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

  const nextMs = computeNextDailySyncUtc(nowMs, 2);
  const countdown = formatCountdownMs(nextMs - nowMs);
  const latestHistory = history[0] ?? null;
  const activeMarket = snapshot.markets[selectedCountryKey];

  const handleCheckLatest = async () => {
    setBusy('snapshot');
    setFeedback(null);
    const result = await onCheckLatestSnapshot();
    setBusy(null);
    if (result === 'updated') {
      setFeedback({ tone: 'good', text: t.syncLiveDone });
    } else if (result === 'same') {
      setFeedback({ tone: 'muted', text: t.syncUpToDate });
    } else {
      setFeedback({ tone: 'bad', text: t.syncLiveError });
    }
  };

  const handleLiveCountry = async () => {
    setBusy('live');
    setFeedback(null);
    const ok = await onLiveRefreshCountry(selectedCountryKey);
    setBusy(null);
    setFeedback(
      ok
        ? {
            tone: 'good',
            text: `${t.syncLiveDone} (${activeMarket?.code ?? selectedCountryKey.toUpperCase()})`,
          }
        : { tone: 'bad', text: t.syncLiveError },
    );
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="sync-dialog-title"
      onClose={onClose}
      className="app-dialog"
      style={{ maxWidth: 'min(580px, calc(100vw - 24px))' }}
    >
      <div className="max-h-[calc(100dvh-32px)] overflow-y-auto p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
          <div className="min-w-0">
            <h1 id="sync-dialog-title" className="text-base sm:text-lg font-bold flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: 'var(--good)' }} />
              {t.syncDialogTitle}
            </h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
              {t.syncScheduleLabel}
            </p>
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

        {/* Status KPIs */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
            <div className="flex items-center gap-1.5" style={{ color: 'var(--fg-muted)' }}>
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: 'var(--good)' }} />
              {t.syncLastLabel}
            </div>
            <div className="mt-1 font-mono-num text-xs sm:text-sm font-semibold">
              {formatUtcShort(snapshot.fetchedAt)}
            </div>
            {liveUpdatedLabel && (
              <div className="mt-0.5 text-[11px] font-medium" style={{ color: 'var(--good)' }}>
                {liveUpdatedLabel}
              </div>
            )}
          </div>

          <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
            <div className="flex items-center gap-1.5" style={{ color: 'var(--fg-muted)' }}>
              <Clock className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              {t.syncNextLabel}
            </div>
            <div className="mt-1 font-mono-num text-base font-bold" style={{ color: 'var(--accent)' }}>
              {countdown}
            </div>
          </div>

          <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
            <div style={{ color: 'var(--fg-muted)' }}>{t.syncFeedsLabel}</div>
            <div className="mt-1 font-mono-num text-sm font-bold">
              {snapshot.feedsOk} / {snapshot.feedsTotal}
            </div>
          </div>

          <div className="rounded-xl p-3" style={{ background: 'var(--surface-muted)' }}>
            <div style={{ color: 'var(--fg-muted)' }}>{t.syncAppsLabel}</div>
            <div className="mt-1 font-mono-num text-sm font-bold">
              {snapshot.uniqueAppCount.toLocaleString()} · {snapshot.countryCount} {t.countriesLabel}
            </div>
          </div>
        </div>

        {/* Manual Refresh Actions */}
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleCheckLatest}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--fg)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy === 'snapshot' ? 'animate-spin' : ''}`} />
            {busy === 'snapshot' ? t.syncRefreshing : t.syncCheckLatest}
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleLiveCountry}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy === 'live' ? 'animate-spin' : ''}`} />
            {busy === 'live'
              ? t.syncRefreshing
              : `${t.syncRefreshCountry} (${activeMarket?.code ?? selectedCountryKey.toUpperCase()})`}
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            className="rounded-xl border px-3 py-2 text-xs"
            style={{
              borderColor:
                feedback.tone === 'good'
                  ? 'color-mix(in srgb, var(--good) 40%, transparent)'
                  : feedback.tone === 'bad'
                    ? 'color-mix(in srgb, var(--bad) 40%, transparent)'
                    : 'var(--border)',
              background:
                feedback.tone === 'good'
                  ? 'color-mix(in srgb, var(--good) 12%, transparent)'
                  : feedback.tone === 'bad'
                    ? 'color-mix(in srgb, var(--bad) 12%, transparent)'
                    : 'var(--surface-muted)',
              color: feedback.tone === 'bad' ? 'var(--bad)' : 'var(--fg)',
            }}
          >
            {feedback.text}
          </div>
        )}

        {/* Daily Diff Highlights */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <TrendingUp className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            {t.syncMoversTitle}
          </div>

          {latestHistory && latestHistory.hasBaseline && latestHistory.topRisers.length > 0 ? (
            <div className="space-y-1.5">
              {latestHistory.topRisers.slice(0, 5).map((r) => (
                <div
                  key={`${r.countryCode}-${r.chartKey}-${r.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                  style={{ background: 'var(--surface-muted)' }}
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono-num font-bold mr-1.5">{r.countryCode}</span>
                    <span className="font-medium">{r.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono-num">
                    <span style={{ color: 'var(--good)' }}>↑{r.delta}</span>
                    <span style={{ color: 'var(--fg-muted)' }}>#{r.rank} · {r.priceLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl p-3 text-xs leading-relaxed" style={{ background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}>
              {t.syncNoBaseline}
            </p>
          )}
        </div>

        {/* Rolling 30-Day Sync History */}
        {history.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold">{t.syncHistoryTitle} ({history.length})</h2>
            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {history.map((item) => (
                <div
                  key={item.date}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-mono-num"
                  style={{ background: 'var(--surface-muted)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold" style={{ color: 'var(--fg)' }}>{item.date}</span>
                    <span style={{ color: 'var(--good)' }}>{item.feedsOk}/{item.feedsTotal}</span>
                  </div>
                  <div className="flex items-center gap-2.5" style={{ color: 'var(--fg-muted)' }}>
                    <span>{item.uniqueApps} apps</span>
                    <span>${item.avgPaidUsd.toFixed(2)}</span>
                    {item.hasBaseline && (
                      <span>+{item.newEntries} {t.syncNewCount}</span>
                    )}
                    <span>{(item.durationMs / 1000).toFixed(1)}s</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
