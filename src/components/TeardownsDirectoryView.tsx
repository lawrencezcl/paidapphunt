import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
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
            Reverse-Engineering Archive · Sorted by Indie Votes
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            Paid App Teardown Library
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Deep architectural breakdowns of profitable paid iOS apps—covering willingness-to-pay psychology, 1–2 star hijack angles, and open-source MVP blueprints.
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
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {visible.map((item) => (
            <article
              key={item.id}
              className="flex flex-col gap-5 p-6 transition-colors hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between dark:hover:bg-slate-800/30"
            >
              <div className="flex items-start gap-4 max-w-3xl">
                <AppIcon
                  name={item.app.name}
                  iconUrl={item.app.iconUrl}
                  accent={item.app.iconAccent}
                />
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {item.app.primaryGenre} ·{' '}
                    {item.app.backendDependency === 'local_only'
                      ? 'Local-Only'
                      : 'Light Cloud'}{' '}
                    · Difficulty{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      {item.app.soloBuildDifficulty}/10
                    </span>{' '}
                    · {item.app.estimatedMvpWeeks}w MVP · {item.publishedAt}
                  </p>
                  <h2 className="text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                    <button
                      type="button"
                      onClick={() => onOpenTeardown(item.slug)}
                      className="text-left hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {item.title}
                    </button>
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.tldrSummary}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {item.payReasonTags.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-6 border-t border-slate-100 pt-4 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0 shrink-0 dark:border-slate-800">
                <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{item.voteWorthBuilding} worth rebuilding</span>
                  <span>·</span>
                  <span>{formatCompactNumber(item.viewCount)} views</span>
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
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
