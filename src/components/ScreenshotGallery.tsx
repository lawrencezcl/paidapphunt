import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isSafeHttpUrl } from '../lib/radar';

interface ScreenshotGalleryProps {
  appName: string;
  screenshots: string[];
  platform?: 'ios' | 'android';
  compact?: boolean;
}

export function ScreenshotGallery({
  appName,
  screenshots,
  platform = 'ios',
  compact = false,
}: ScreenshotGalleryProps) {
  const validShots = screenshots.filter((u) => isSafeHttpUrl(u));
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const visibleShots = validShots.filter((u) => !failedMap[u]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIdx(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev + 1) % visibleShots.length,
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) =>
          prev === null
            ? null
            : (prev - 1 + visibleShots.length) % visibleShots.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, visibleShots.length]);

  if (visibleShots.length === 0) {
    return null;
  }

  const storeLabel = platform === 'android' ? 'Google Play' : 'App Store';

  return (
    <section aria-label={`${appName} ${storeLabel} screenshots`} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Official {storeLabel} Screens ·{' '}
          <span className="font-mono tabular-nums">{visibleShots.length}</span>{' '}
          captured · Click any screen to inspect
        </p>
      </div>

      <div
        className={`flex gap-3.5 overflow-x-auto pb-2 ${
          compact ? 'snap-x' : 'snap-x'
        }`}
      >
        {visibleShots.map((url, idx) => (
          <button
            key={url}
            type="button"
            onClick={() => setLightboxIdx(idx)}
            aria-label={`Inspect ${appName} screenshot ${idx + 1} of ${visibleShots.length}`}
            className={`group relative shrink-0 snap-start overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-xs transition-all hover:-translate-y-0.5 hover:border-blue-500 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-600 dark:border-slate-800 dark:bg-slate-900 ${
              compact ? 'w-32 sm:w-36' : 'w-40 sm:w-44'
            }`}
          >
            <div className="aspect-[9/16] w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
              <img
                src={url}
                alt={`${appName} App Store screen ${idx + 1}`}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedMap((prev) => ({ ...prev, [url]: true }))
                }
                className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
              />
            </div>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100"
            >
              <Expand className="h-3.5 w-3.5" />
            </span>
          </button>
        ))}
      </div>

      {lightboxIdx !== null && visibleShots[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${appName} screenshot preview`}
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] max-w-2xl flex-col items-center gap-4"
          >
            <div className="flex w-full items-center justify-between text-xs text-slate-300">
              <span className="font-semibold text-white">
                {appName} · Screen{' '}
                <span className="font-mono tabular-nums">
                  {lightboxIdx + 1}/{visibleShots.length}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close screenshot preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative flex items-center gap-3">
              {visibleShots.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx(
                      (lightboxIdx - 1 + visibleShots.length) %
                        visibleShots.length,
                    )
                  }
                  aria-label="Previous screenshot"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              <img
                src={visibleShots[lightboxIdx]}
                alt={`${appName} screenshot ${lightboxIdx + 1}`}
                referrerPolicy="no-referrer"
                className="max-h-[78vh] w-auto rounded-2xl border border-white/15 bg-slate-900 shadow-2xl"
              />

              {visibleShots.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((lightboxIdx + 1) % visibleShots.length)
                  }
                  aria-label="Next screenshot"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
