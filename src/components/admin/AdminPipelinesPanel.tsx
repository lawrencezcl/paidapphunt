import {
  Clock,
  ExternalLink,
  Globe2,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../../lib/radar';
import { computeRemainingMs, formatCountdown } from '../../lib/scheduler';
import type {
  CasePipelineStatusResponse,
  CountryCode,
  GithubCategoryTag,
  GithubTool,
  ScannerStatusResponse,
} from '../../types/radar';

interface AdminPipelinesPanelProps {
  adminToken: string;
}

const GITHUB_CATEGORIES: GithubCategoryTag[] = [
  'local-db',
  'paywall-iap',
  'on-device-ai',
  'ui-kit',
  'audio-video',
];

export function AdminPipelinesPanel({ adminToken }: AdminPipelinesPanelProps) {
  const [syncingCountry, setSyncingCountry] = useState<CountryCode | null>(null);
  const [syncResults, setSyncResults] = useState<Partial<Record<CountryCode, string>>>({});
  const [tools, setTools] = useState<GithubTool[]>([]);
  const [lastGhSync, setLastGhSync] = useState('');
  const [syncingGh, setSyncingGh] = useState(false);
  const [scannerStatus, setScannerStatus] = useState<ScannerStatusResponse | null>(null);
  const [runningFullScan, setRunningFullScan] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [casePipeline, setCasePipeline] = useState<CasePipelineStatusResponse | null>(null);
  const [runningCaseBatch, setRunningCaseBatch] = useState(false);
  const [togglingCaseAuto, setTogglingCaseAuto] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Add new repo form
  const [repoFullName, setRepoFullName] = useState('');
  const [description, setDescription] = useState('');
  const [primaryLanguage, setPrimaryLanguage] = useState('Swift');
  const [categoryTag, setCategoryTag] = useState<GithubCategoryTag>('local-db');
  const [aiIndieUseCase, setAiIndieUseCase] = useState('');
  const [stars, setStars] = useState('2500');
  const [addingRepo, setAddingRepo] = useState(false);

  const loadTools = useCallback(async () => {
    try {
      const [arsenalRes, scanRes, casePipeRes] = await Promise.all([
        api.getArsenal(),
        api.getScannerStatus(),
        api.getCasePipelineStatus(),
      ]);
      setTools(arsenalRes.tools);
      setLastGhSync(arsenalRes.lastSyncedAt);
      setScannerStatus(scanRes);
      setCasePipeline(casePipeRes);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadTools();
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [loadTools]);

  const handleToggleAutoScan = async () => {
    if (!scannerStatus) return;
    setTogglingAuto(true);
    setNotice(null);
    try {
      const next = await api.updateAdminScanner(
        { autoScanEnabled: !scannerStatus.autoScanEnabled },
        adminToken,
      );
      setScannerStatus(next);
      setNotice({
        kind: 'success',
        text: `Automated 4-hour background scanner ${next.autoScanEnabled ? 'enabled' : 'paused'}.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to update scanner schedule.',
      });
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleRunFullScan = async () => {
    setRunningFullScan(true);
    setNotice(null);
    try {
      const { run, status } = await api.triggerMarketScan('manual');
      setScannerStatus(status);
      setNotice({ kind: 'success', text: run.summary });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Full 6-market scan failed.',
      });
    } finally {
      setRunningFullScan(false);
    }
  };

  const handleToggleAutoCaseBatch = async () => {
    if (!casePipeline) return;
    setTogglingCaseAuto(true);
    setNotice(null);
    try {
      const next = await api.updateAdminCasePipeline(
        { autoBatchEnabled: !casePipeline.autoBatchEnabled },
        adminToken,
      );
      setCasePipeline(next);
      setNotice({
        kind: 'success',
        text: `Automated 4-hour 10-case Indie Writer pipeline ${next.autoBatchEnabled ? 'enabled' : 'paused'}.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to update Indie Case Writer schedule.',
      });
    } finally {
      setTogglingCaseAuto(false);
    }
  };

  const handleRunCaseBatch = async () => {
    setRunningCaseBatch(true);
    setNotice(null);
    try {
      const { run, status } = await api.triggerCaseBatch({
        batchSize: 10,
        trigger: 'manual_batch',
      });
      setCasePipeline(status);
      setNotice({ kind: 'success', text: run.summary });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : '10-case Indie Developer Search & Thinking-API batch failed.',
      });
      api
        .getCasePipelineStatus()
        .then(setCasePipeline)
        .catch(() => {});
    } finally {
      setRunningCaseBatch(false);
    }
  };

  const handleSyncCountry = async (country: CountryCode) => {
    setSyncingCountry(country);
    setNotice(null);
    try {
      const res = await api.syncCharts(country, 'top_paid');
      const count = res.syncedCount ?? res.rows.length;
      setSyncResults((prev) => ({
        ...prev,
        [country]: `${count} synced · ${new Date().toLocaleTimeString()}`,
      }));
      setNotice({
        kind: 'success',
        text: `Synced ${count} live rankings for ${COUNTRY_META[country].nameEn} (${COUNTRY_META[country].code}).`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : `Sync failed for ${country.toUpperCase()}.`,
      });
    } finally {
      setSyncingCountry(null);
    }
  };

  const handleSyncGithub = async () => {
    setSyncingGh(true);
    setNotice(null);
    try {
      const res = await api.syncArsenal();
      setTools(res.tools);
      setLastGhSync(res.lastSyncedAt);
      setNotice({
        kind: 'success',
        text: `Refreshed star velocity for ${res.syncedCount} GitHub repositories.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'GitHub sync failed.',
      });
    } finally {
      setSyncingGh(false);
    }
  };

  const handleAddRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoFullName.trim()) return;
    setAddingRepo(true);
    setNotice(null);
    try {
      const res = await api.addAdminArsenalTool(
        {
          repoFullName: repoFullName.trim(),
          description: description.trim(),
          primaryLanguage: primaryLanguage.trim() || 'Swift',
          categoryTag,
          aiIndieUseCase: aiIndieUseCase.trim(),
          stars: Number(stars) || 1200,
        },
        adminToken,
      );
      setTools((prev) => [
        res.tool,
        ...prev.filter(
          (t) => t.repoFullName.toLowerCase() !== res.tool.repoFullName.toLowerCase(),
        ),
      ]);
      setRepoFullName('');
      setDescription('');
      setAiIndieUseCase('');
      setNotice({
        kind: 'success',
        text: `Added ${res.tool.repoFullName} to GitHub Indie Arsenal.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to add repository.',
      });
    } finally {
      setAddingRepo(false);
    }
  };

  const handleDeleteRepo = async (repo: string) => {
    setNotice(null);
    try {
      await api.deleteAdminArsenalTool(repo, adminToken);
      setTools((prev) => prev.filter((t) => t.repoFullName !== repo));
      setNotice({ kind: 'success', text: `Removed ${repo} from Indie Arsenal.` });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove repository.',
      });
    }
  };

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

      {/* Automated 4-Hour Background Market Intelligence Scheduler */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                4-Hour Automated Market Intelligence Scanner
              </h2>
              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {scannerStatus?.cronExpression ?? '0 */4 * * *'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Scans all 6 high-ARPU storefronts (US/JP/GB/DE/HK/TW) &amp; GitHub star velocity every 4 hours (UTC 00/04/08/12/16/20) and auto-publishes fresh movers to the main Command Station.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={togglingAuto || !scannerStatus}
              onClick={handleToggleAutoScan}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                scannerStatus?.autoScanEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Auto-Scan 4h: {scannerStatus?.autoScanEnabled ? 'ON' : 'PAUSED'}
            </button>
            <button
              type="button"
              disabled={runningFullScan || Boolean(scannerStatus?.isScanning)}
              onClick={handleRunFullScan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {runningFullScan || scannerStatus?.isScanning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {runningFullScan || scannerStatus?.isScanning
                ? 'Scanning 6 Markets...'
                : 'Run 6-Market Scan Now'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Next Scheduled Run</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {scannerStatus?.autoScanEnabled === false
                ? 'PAUSED'
                : scannerStatus?.nextScanAt
                  ? formatCountdown(computeRemainingMs(scannerStatus.nextScanAt, nowMs))
                  : '04:00:00'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Last Completed Sweep</p>
            <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {scannerStatus?.lastScanAt
                ? scannerStatus.lastScanAt.slice(0, 16).replace('T', ' ') + ' UTC'
                : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Completed Runs</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {scannerStatus?.totalCompletedRuns ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Latest Signals Detected</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {scannerStatus?.latestSignals.length ?? 0} signals
            </p>
          </div>
        </div>

        {/* Execution History Table */}
        {scannerStatus && scannerStatus.recentRuns.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-3 py-2">Timestamp (UTC)</th>
                  <th className="px-3 py-2">Trigger</th>
                  <th className="px-3 py-2">Markets</th>
                  <th className="px-3 py-2 text-right">Rows</th>
                  <th className="px-3 py-2 text-right">New / Movers</th>
                  <th className="px-3 py-2 text-right">Duration</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {scannerStatus.recentRuns.slice(0, 8).map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                      {run.completedAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] uppercase text-slate-600 dark:text-slate-400">
                      {run.trigger}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {run.marketsScanned.length > 0
                        ? run.marketsScanned.map((m) => m.toUpperCase()).join(' ')
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {run.appsRefreshed}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{run.newEntriesCount} / {run.rankMoversCount}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                      {(run.durationMs / 1000).toFixed(1)}s
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] font-semibold">
                      <span
                        className={
                          run.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : run.status === 'partial'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {run.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Automated 4-Hour Indie Case Studies Search + Thinking-API Writer Pipeline (10 Cases / 4h) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                4-Hour Indie Case Studies AI Writer Pipeline (10 Cases / 4h)
              </h2>
              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {casePipeline?.cronExpression ?? '0 */4 * * *'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Searches live web sources for 10 unique profitable solo-developer cases every 4 hours, polishes &amp; writes full 5-section articles with Gemini Thinking HIGH, and auto-uploads to /cases.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={togglingCaseAuto || !casePipeline}
              onClick={handleToggleAutoCaseBatch}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                casePipeline?.autoBatchEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Auto-Batch 4h: {casePipeline?.autoBatchEnabled ? 'ON' : 'PAUSED'}
            </button>
            <button
              type="button"
              disabled={runningCaseBatch || Boolean(casePipeline?.isRunning)}
              onClick={handleRunCaseBatch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {runningCaseBatch || casePipeline?.isRunning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {runningCaseBatch || casePipeline?.isRunning
                ? 'Searching & Writing 10 Cases...'
                : 'Run 10-Case Search & Write'}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Next 10-Case Batch</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {casePipeline?.autoBatchEnabled === false
                ? 'PAUSED'
                : casePipeline?.nextBatchAt
                  ? formatCountdown(computeRemainingMs(casePipeline.nextBatchAt, nowMs))
                  : '04:00:00'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Published Cases Live</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {casePipeline?.totalCasesPublished ?? 0} cases
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">Completed Batches</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-white">
              {casePipeline?.totalCompletedBatches ?? 0}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] font-medium text-slate-500">AI Writer Engine</p>
            <p className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              Thinking HIGH + Search
            </p>
          </div>
        </div>

        {casePipeline && casePipeline.recentBatches.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-3 py-2">Timestamp (UTC)</th>
                  <th className="px-3 py-2">Trigger</th>
                  <th className="px-3 py-2">Search Theme</th>
                  <th className="px-3 py-2 text-right">Search / Polish / Pub</th>
                  <th className="px-3 py-2 text-right">Duration</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {casePipeline.recentBatches.slice(0, 8).map((batch) => (
                  <tr key={batch.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                      {batch.completedAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] uppercase text-slate-600 dark:text-slate-400">
                      {batch.trigger}
                    </td>
                    <td className="px-3 py-2 max-w-[220px] truncate text-slate-800 dark:text-slate-200">
                      {batch.searchTheme}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {batch.searchedCount} → {batch.polishedCount} → {batch.publishedCount}/{batch.targetCount}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                      {(batch.durationMs / 1000).toFixed(1)}s
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] font-semibold">
                      <span
                        className={
                          batch.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : batch.status === 'partial'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {batch.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 6-Country Apple RSS Chart Sync Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            6-Market Apple Storefront Sync Pipeline
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Trigger on-demand live Apple RSS Top Paid chart ingestion for individual high-ARPU markets.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ALLOWED_COUNTRIES.map((code) => {
            const meta = COUNTRY_META[code];
            const busy = syncingCountry === code;
            return (
              <div
                key={code}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div>
                  <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    {meta.code} · {meta.nameEn}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {syncResults[code] || `${meta.currency} storefront ready`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncingCountry !== null}
                  onClick={() => handleSyncCountry(code)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
                  {busy ? 'Syncing' : 'Sync'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* GitHub Indie Arsenal CRUD */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                GitHub Indie Arsenal Repository Manager ({tools.length})
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Curate open-source mobile libraries linked into Teardown Section 5 blueprints. Last synced:{' '}
              <span className="font-mono">{lastGhSync ? lastGhSync.slice(0, 16).replace('T', ' ') : '—'}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={syncingGh}
            onClick={handleSyncGithub}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingGh ? 'animate-spin' : ''}`} />
            Refresh GitHub Stars
          </button>
        </div>

        {/* Add Custom Repository Form */}
        <form
          onSubmit={handleAddRepo}
          className="mt-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5 sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-950/40"
        >
          <input
            type="text"
            required
            value={repoFullName}
            onChange={(e) => setRepoFullName(e.target.value)}
            placeholder="owner/repo (e.g. groue/GRDB.swift)"
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={primaryLanguage}
            onChange={(e) => setPrimaryLanguage(e.target.value)}
            placeholder="Language (Swift / Kotlin)"
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            value={categoryTag}
            onChange={(e) => setCategoryTag(e.target.value as GithubCategoryTag)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {GITHUB_CATEGORIES.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={stars}
            onChange={(e) => setStars(e.target.value)}
            placeholder="Stars"
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={addingRepo}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            {addingRepo ? 'Adding...' : 'Add Repo'}
          </button>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short repo description..."
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={aiIndieUseCase}
            onChange={(e) => setAiIndieUseCase(e.target.value)}
            placeholder="Indie MVP use case (e.g. Offline encrypted SQLite sync)"
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </form>

        {/* Repository List */}
        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {tools.map((tool) => (
            <div
              key={tool.repoFullName}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <a
                    href={tool.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono font-semibold text-blue-700 hover:underline dark:text-blue-400"
                  >
                    {tool.repoFullName}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="font-mono text-[11px] text-slate-500">
                    {tool.primaryLanguage} · {tool.categoryTag} · ★{tool.stars.toLocaleString()}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-slate-600 dark:text-slate-400">
                  {tool.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteRepo(tool.repoFullName)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
