import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import { formatCompactNumber, isSafeHttpUrl } from '../lib/radar';
import type { GithubCategoryTag, GithubTool } from '../types/radar';

interface ArsenalViewProps {
  locale: Locale;
  onOpenTeardown: (slug: string) => void;
}

const CATEGORIES: Array<{ id: GithubCategoryTag | 'all'; label: string }> = [
  { id: 'all', label: 'All Kits' },
  { id: 'local-db', label: 'Local DB & Sync' },
  { id: 'paywall-iap', label: 'Paywall & IAP' },
  { id: 'on-device-ai', label: 'On-Device AI' },
  { id: 'ui-kit', label: 'Native UI & State' },
  { id: 'audio-video', label: 'Audio & Media' },
];

export function ArsenalView({ locale, onOpenTeardown }: ArsenalViewProps) {
  const t = COPY[locale];
  const [tools, setTools] = useState<GithubTool[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    GithubCategoryTag | 'all'
  >('all');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getArsenal()
      .then((res) => {
        if (!active) return;
        setTools(res.tools);
        setLastSyncedAt(res.lastSyncedAt);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleTools = useMemo(() => {
    if (selectedCategory === 'all') return tools;
    return tools.filter((tool) => tool.categoryTag === selectedCategory);
  }, [tools, selectedCategory]);

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await api.syncArsenal();
      setTools(res.tools);
      setLastSyncedAt(res.lastSyncedAt);
      setNotice(`Synced ${res.syncedCount} high-growth repositories from GitHub API.`);
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Unable to sync GitHub repositories.',
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-5 border-b border-slate-200 pb-8 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open-Source Building Blocks · Last Sync{' '}
            <span className="font-mono tabular-nums">
              {lastSyncedAt ? lastSyncedAt.slice(0, 10) : '2026-12-08'}
            </span>
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            {t.arsenalTitle}
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            {t.arsenalSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing GitHub...' : 'Sync GitHub Repos'}
        </button>
      </section>

      <div
        role="group"
        aria-label="Filter open-source repositories by category"
        className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-900"
      >
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedCategory(cat.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
          {notice}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading GitHub arsenal...
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {visibleTools.map((tool) => (
            <article
              key={tool.repoFullName}
              className="flex flex-col gap-4 p-6 lg:flex-row lg:items-start lg:justify-between"
            >
              <div className="max-w-3xl space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {tool.primaryLanguage}
                  </span>
                  <span>·</span>
                  <span>{tool.categoryTag}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatCompactNumber(tool.stars)} ★
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{tool.recentStarGrowth} recent stars
                  </span>
                </div>

                <h2 className="text-base font-bold text-slate-950 dark:text-white">
                  {isSafeHttpUrl(tool.htmlUrl) ? (
                    <a
                      href={tool.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                    >
                      {tool.repoFullName}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="font-mono">{tool.repoFullName}</span>
                  )}
                </h2>

                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {tool.description}
                </p>

                <p className="text-sm text-slate-800 dark:text-slate-200">
                  <span className="font-semibold">Indie replication angle: </span>
                  {tool.aiIndieUseCase}
                </p>
              </div>

              {tool.matchedTeardownSlugs.length > 0 && (
                <div className="flex flex-col items-start gap-2 lg:items-end shrink-0">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Matched teardowns
                  </span>
                  <div className="flex flex-wrap gap-2 lg:justify-end">
                    {tool.matchedTeardownSlugs.map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => onOpenTeardown(slug)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-medium text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-400 dark:hover:text-blue-400"
                      >
                        {slug.split('-ios-')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
