import { ExternalLink, Globe2, Plus, RefreshCw, Trash2, Wrench } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../../lib/radar';
import type { CountryCode, GithubCategoryTag, GithubTool } from '../../types/radar';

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
      const res = await api.getArsenal();
      setTools(res.tools);
      setLastGhSync(res.lastSyncedAt);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadTools();
  }, [loadTools]);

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
