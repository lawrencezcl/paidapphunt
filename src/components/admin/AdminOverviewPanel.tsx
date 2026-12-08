import {
  Activity,
  Database,
  Download,
  FileEdit,
  Globe2,
  Loader2,
  RefreshCw,
  Users,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type AdminOverviewResponse } from '../../lib/api';
import { exportIntelligenceCsv } from '../../lib/intelligence';

interface AdminOverviewPanelProps {
  adminToken: string;
  onNavigateModule: (module: 'editorial' | 'catalog' | 'community' | 'pipelines' | 'settings') => void;
}

export function AdminOverviewPanel({
  adminToken,
  onNavigateModule,
}: AdminOverviewPanelProps) {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminOverview(adminToken);
      setData(res);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load operations overview.',
      });
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleQuickSyncUs = async () => {
    setBusyAction('sync-us');
    setNotice(null);
    try {
      const res = await api.syncCharts('us', 'top_paid');
      setNotice({
        kind: 'success',
        text: `Synced ${res.syncedCount ?? res.rows.length} live US Top Paid rankings.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Apple chart sync failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickSyncGithub = async () => {
    setBusyAction('sync-gh');
    setNotice(null);
    try {
      const res = await api.syncArsenal();
      setNotice({
        kind: 'success',
        text: `Synced ${res.syncedCount} repositories in GitHub Indie Arsenal.`,
      });
      await loadOverview();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'GitHub Arsenal sync failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCatalogCsv = async () => {
    setBusyAction('export-csv');
    setNotice(null);
    try {
      const intel = await api.getIntelligence({ platform: 'all', country: 'all' });
      const csv = exportIntelligenceCsv(intel.scatterPoints);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `paidapphunt-catalog-snapshot-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice({
        kind: 'success',
        text: `Exported ${intel.scatterPoints.length} catalog intelligence rows to CSV.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'CSV export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading operations telemetry...
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 4-KPI Operations Telemetry Strip */}
      {stats && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigateModule('catalog')}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Indexed Paid Catalog</span>
              <Database className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {stats.totalApps.toLocaleString()}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {stats.iosApps} iOS · {stats.androidApps} AOS · {stats.localOnlyPct}% Local-Only
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateModule('editorial')}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Editorial Overrides</span>
              <FileEdit className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {stats.editorialPublished}
              <span className="ml-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                {stats.editorialDrafts} drafts
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {stats.totalViews.toLocaleString()} views · {stats.totalVotes} indie votes
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateModule('community')}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Community & Digest</span>
              <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {stats.totalSubscribers.toLocaleString()}
              <span className="ml-1.5 text-xs font-normal text-slate-500">subs</span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {stats.totalUsers} registered devs · {stats.totalComments} comments
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateModule('settings')}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Auth Wall & Spotlight</span>
              <Activity className="h-4 w-4 text-slate-500 dark:text-slate-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white">
              {data?.settings.authWallEnabled ? 'Gated' : 'Open'}
            </div>
            <div className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Default: {data?.settings.defaultCountry.toUpperCase()} · {stats.easySoloCount} easy MVPs
            </div>
          </button>
        </div>
      )}

      {/* Quick Operations Control Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Quick Operations & Data Pipelines
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Last Apple Sync: <span className="font-mono">{stats?.lastAppleSyncAt.slice(0, 16).replace('T', ' ')}</span> · Last GitHub Sync:{' '}
              <span className="font-mono">{stats?.lastGithubSyncAt.slice(0, 16).replace('T', ' ')}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleQuickSyncUs}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Globe2 className={`h-3.5 w-3.5 ${busyAction === 'sync-us' ? 'animate-spin' : ''}`} />
              Sync US Charts
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleQuickSyncGithub}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Wrench className={`h-3.5 w-3.5 ${busyAction === 'sync-gh' ? 'animate-spin' : ''}`} />
              Sync GitHub Arsenal
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportCatalogCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              Export Catalog CSV
            </button>
            <button
              type="button"
              onClick={loadOverview}
              aria-label="Refresh overview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* Persisted Operations Audit Log */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Admin Operations Audit Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chronological record of catalog edits, editorial promotions, moderation, and security events.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {data?.auditLog.length ?? 0} recent events
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                <th className="px-5 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-4 py-2.5">Detail</th>
                <th className="px-5 py-2.5 text-right">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.auditLog ?? []).map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    {entry.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-blue-700 dark:text-blue-400">
                    {entry.action}
                  </td>
                  <td className="max-w-[200px] truncate px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                    {entry.target}
                  </td>
                  <td className="max-w-md truncate px-4 py-2.5 text-slate-600 dark:text-slate-400">
                    {entry.detail}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono text-slate-500">
                    {entry.actor}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
