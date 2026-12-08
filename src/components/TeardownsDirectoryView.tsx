import { ArrowRight, Clock, Loader2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type TeardownSummary } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import { formatCompactNumber } from '../lib/radar';
import { AppIcon } from './AppIcon';

interface TeardownsDirectoryViewProps {
  locale: Locale;
  onOpenTeardown: (slug: string) => void;
  onOpenAnalyze: () => void;
}

export function TeardownsDirectoryView({
  locale,
  onOpenTeardown,
  onOpenAnalyze,
}: TeardownsDirectoryViewProps) {
  const t = COPY[locale];
  const [items, setItems] = useState<TeardownSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyEasy, setOnlyEasy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .listTeardowns()
      .then((res) => {
        if (active) setItems(res.teardowns);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visible = onlyEasy
    ? items.filter((item) => item.app.soloBuildDifficulty <= 4)
    : items;

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-5 border-b border-slate-200 pb-8 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Reverse-Engineering Archive ·{' '}
            <span className="font-mono tabular-nums">{items.length}</span> Published Reports · Sorted by Indie Votes
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Paid App Teardown Library
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Deep architectural breakdowns of profitable paid iOS apps—with official App Store screens, willingness-to-pay psychology, 1–2 star hijack angles, and open-source MVP blueprints.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            aria-pressed={onlyEasy}
            onClick={() => setOnlyEasy((v) => !v)}
            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlyEasy
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            Solo Difficulty ≤ 4
          </button>

          <button
            type="button"
            onClick={onOpenAnalyze}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.analyzeApp}
          </button>
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading teardowns...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {visible.map((item) => {
            const shots = (item.screenshots ?? []).slice(0, 3);
            const diffPct = Math.min(100, Math.max(10, item.app.soloBuildDifficulty * 10));
            return (
              <article
                key={item.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                  {/* Editorial Summary Column */}
                  <div className="space-y-3 lg:col-span-8">
                    <div className="flex items-start gap-4">
                      <AppIcon
                        name={item.app.name}
                        iconUrl={item.app.iconUrl}
                        accent={item.app.iconAccent}
                        size="lg"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <span>{item.app.primaryGenre}</span>
                          <span>·</span>
                          <span>
                            {item.app.backendDependency === 'local_only'
                              ? 'Local-Only ($0)'
                              : 'Light Cloud'}
                          </span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {item.app.estimatedMvpWeeks}w MVP
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="h-3 w-3" />
                            {item.readMinutes || 4}m read
                          </span>
                        </p>

                        <h2 className="text-lg font-bold tracking-tight text-slate-950 sm:text-xl dark:text-white">
                          <button
                            type="button"
                            onClick={() => onOpenTeardown(item.slug)}
                            className="text-left transition-colors hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            {item.title}
                          </button>
                        </h2>
                      </div>
                    </div>

                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.tldrSummary}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 dark:text-slate-400">
                            Solo Difficulty
                          </span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                item.app.soloBuildDifficulty <= 3
                                  ? 'bg-emerald-500'
                                  : item.app.soloBuildDifficulty <= 6
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                              }`}
                              style={{ width: `${diffPct}%` }}
                            />
                          </div>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {item.app.soloBuildDifficulty}/10
                          </span>
                        </div>

                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.voteWorthBuilding} worth rebuilding ·{' '}
                          {formatCompactNumber(item.viewCount)} views
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenTeardown(item.slug)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-blue-500 dark:hover:text-white"
                      >
                        {t.readTeardown}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Mini App Store Screenshot Preview Strip */}
                  {shots.length > 0 && (
                    <div className="lg:col-span-4">
                      <button
                        type="button"
                        onClick={() => onOpenTeardown(item.slug)}
                        aria-label={`Inspect ${item.app.name} screenshots and teardown`}
                        className="grid w-full grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 transition-colors group-hover:border-blue-300 dark:border-slate-800 dark:bg-slate-950/60 dark:group-hover:border-blue-800"
                      >
                        {shots.map((url, idx) => (
                          <div
                            key={url}
                            className="aspect-[9/16] overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
                          >
                            <img
                              src={url}
                              alt={`${item.app.name} screen ${idx + 1}`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover object-top"
                            />
                          </div>
                        ))}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
