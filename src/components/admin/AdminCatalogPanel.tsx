import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileEdit,
  Loader2,
  Save,
  Search,
  Square,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type AdminCatalogApp, type AdminTeardownItem } from '../../lib/api';
import type {
  BackendDependency,
  MonetizationType,
  PlatformFilter,
} from '../../types/radar';
import { AppIcon } from '../AppIcon';

interface AdminCatalogPanelProps {
  adminToken: string;
  onPromotedToEditorial: (teardown: AdminTeardownItem) => void;
}

export function AdminCatalogPanel({
  adminToken,
  onPromotedToEditorial,
}: AdminCatalogPanelProps) {
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [genre, setGenre] = useState('all');
  const [backend, setBackend] = useState<BackendDependency | 'all'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [apps, setApps] = useState<AdminCatalogApp[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBackend, setBulkBackend] = useState<BackendDependency | ''>('');
  const [bulkDiff, setBulkDiff] = useState<string>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Inline Edit Modal state
  const [editingApp, setEditingApp] = useState<AdminCatalogApp | null>(null);
  const [editDiff, setEditDiff] = useState(4);
  const [editWeeks, setEditWeeks] = useState(3);
  const [editBackend, setEditBackend] = useState<BackendDependency>('local_only');
  const [editMonetization, setEditMonetization] = useState<MonetizationType>('paid_upfront');
  const [editGenre, setEditGenre] = useState('');
  const [editPrice, setEditPrice] = useState('4.99');
  const [editSnippet, setEditSnippet] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [search]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminCatalog(
        {
          platform,
          genre,
          backend,
          q: debouncedSearch,
          page,
          limit: 20,
        },
        adminToken,
      );
      setApps(res.apps);
      setGenres(res.genres);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setSelectedIds(new Set());
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load app catalog.',
      });
    } finally {
      setLoading(false);
    }
  }, [adminToken, platform, genre, backend, debouncedSearch, page]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const openEditModal = (app: AdminCatalogApp) => {
    setEditingApp(app);
    setEditDiff(app.soloBuildDifficulty);
    setEditWeeks(app.estimatedMvpWeeks);
    setEditBackend(app.backendDependency);
    setEditMonetization(app.monetizationType);
    setEditGenre(app.primaryGenre);
    setEditPrice(app.primaryPriceUsd.toFixed(2));
    setEditSnippet(app.descriptionSnippet ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    setSavingEdit(true);
    setNotice(null);
    try {
      const parsedPrice = Number(editPrice);
      const res = await api.updateAdminApp(
        editingApp.id,
        {
          soloBuildDifficulty: editDiff,
          estimatedMvpWeeks: editWeeks,
          backendDependency: editBackend,
          monetizationType: editMonetization,
          primaryGenre: editGenre,
          descriptionSnippet: editSnippet,
          priceUsd: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : undefined,
        },
        adminToken,
      );
      setApps((prev) => prev.map((a) => (a.id === res.app.id ? res.app : a)));
      setEditingApp(null);
      setNotice({
        kind: 'success',
        text: `Updated "${res.app.name}" — changes are live across Radar, Insights & Teardowns.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update app.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBulkApply = async () => {
    if (!selectedIds.size || (!bulkBackend && !bulkDiff)) return;
    setBulkBusy(true);
    setNotice(null);
    try {
      const res = await api.bulkUpdateAdminApps(
        Array.from(selectedIds),
        {
          backendDependency: bulkBackend || undefined,
          soloBuildDifficulty: bulkDiff ? Number(bulkDiff) : undefined,
        },
        adminToken,
      );
      setBulkBackend('');
      setBulkDiff('');
      setNotice({
        kind: 'success',
        text: `Bulk updated ${res.updatedCount} catalog apps.`,
      });
      await loadCatalog();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Bulk update failed.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const handlePromote = async (app: AdminCatalogApp) => {
    setPromotingId(app.id);
    setNotice(null);
    try {
      const res = await api.promoteAdminTeardown(app.id, adminToken);
      onPromotedToEditorial(res.teardown);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not promote app to editorial.',
      });
    } finally {
      setPromotingId(null);
    }
  };

  const toggleAllVisible = () => {
    if (selectedIds.size === apps.length && apps.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(apps.map((a) => a.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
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

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search 1,000 apps by name, developer, genre, or store ID..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Platform filter"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as PlatformFilter);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Platforms</option>
            <option value="ios">iOS (500)</option>
            <option value="android">Android (500)</option>
          </select>

          <select
            aria-label="Category filter"
            value={genre}
            onChange={(e) => {
              setGenre(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Categories</option>
            {genres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            aria-label="Backend filter"
            value={backend}
            onChange={(e) => {
              setBackend(e.target.value as BackendDependency | 'all');
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All Architectures</option>
            <option value="local_only">Local-Only</option>
            <option value="light_cloud">Light Cloud</option>
            <option value="heavy_backend">Heavy Backend</option>
          </select>
        </div>

        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {total.toLocaleString()} matching apps
        </span>
      </div>

      {/* Contextual Multi-Select Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/35">
          <span className="font-semibold text-blue-950 dark:text-blue-100">
            {selectedIds.size} app{selectedIds.size > 1 ? 's' : ''} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkBackend}
              onChange={(e) => setBulkBackend(e.target.value as BackendDependency | '')}
              className="rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs text-slate-800 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Set Architecture...</option>
              <option value="local_only">Local-Only</option>
              <option value="light_cloud">Light Cloud</option>
              <option value="heavy_backend">Heavy Backend</option>
            </select>
            <select
              value={bulkDiff}
              onChange={(e) => setBulkDiff(e.target.value)}
              className="rounded-md border border-blue-200 bg-white px-2.5 py-1 text-xs text-slate-800 dark:border-blue-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">Set Difficulty...</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => (
                <option key={d} value={d}>
                  Difficulty {d}/10
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bulkBusy || (!bulkBackend && !bulkDiff)}
              onClick={handleBulkApply}
              className="rounded-md bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {bulkBusy ? 'Applying...' : 'Apply Bulk Update'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-600 hover:underline dark:text-slate-300"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Paginated 1,000-App Management Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                <th className="w-10 px-4 py-2.5">
                  <button
                    type="button"
                    aria-label="Toggle select all visible rows"
                    onClick={toggleAllVisible}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {selectedIds.size === apps.length && apps.length > 0 ? (
                      <CheckSquare className="h-4 w-4 text-blue-600" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                </th>
                <th className="px-3 py-2.5">App & Developer</th>
                <th className="px-3 py-2.5">Store / Genre</th>
                <th className="px-3 py-2.5 text-right">Price</th>
                <th className="px-3 py-2.5">Architecture</th>
                <th className="px-3 py-2.5 text-right">Solo Build</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                    Loading catalog...
                  </td>
                </tr>
              ) : apps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No catalog apps match the current filters.
                  </td>
                </tr>
              ) : (
                apps.map((app) => {
                  const checked = selectedIds.has(app.id);
                  return (
                    <tr
                      key={app.id}
                      className={
                        checked
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleOne(app.id)}
                          aria-label={`Select ${app.name}`}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <AppIcon
                            iconUrl={app.iconUrl}
                            name={app.name}
                            accent={app.iconAccent}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="max-w-[220px] truncate font-semibold text-slate-900 dark:text-slate-100">
                              {app.name}
                            </div>
                            <div className="max-w-[220px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {app.developer} · {app.ratingCount.toLocaleString()} ratings
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                        <span className="font-mono text-[11px] uppercase">
                          {app.platform}
                        </span>{' '}
                        · {app.primaryGenre}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {app.formattedPrice}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {app.backendDependency}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        D{app.soloBuildDifficulty}/10 · {app.estimatedMvpWeeks}w
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(app)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={promotingId === app.id}
                            onClick={() => handlePromote(app)}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            <FileEdit className="h-3 w-3" />
                            {promotingId === app.id ? 'Opening...' : 'Studio'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Edit App Modal */}
      {editingApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingApp(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <AppIcon
                  iconUrl={editingApp.iconUrl}
                  name={editingApp.name}
                  accent={editingApp.iconAccent}
                  size="sm"
                />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Edit Catalog Record: {editingApp.name}
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    {editingApp.platform.toUpperCase()} · {editingApp.storeId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingApp(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Primary USD Price
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.49"
                  max="999"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Category</span>
                <input
                  type="text"
                  value={editGenre}
                  onChange={(e) => setEditGenre(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Solo Difficulty (1–10)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={editDiff}
                  onChange={(e) => setEditDiff(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Estimated MVP Weeks
                </span>
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={editWeeks}
                  onChange={(e) => setEditWeeks(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Backend Architecture
                </span>
                <select
                  value={editBackend}
                  onChange={(e) => setEditBackend(e.target.value as BackendDependency)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="local_only">local_only ($0 Server)</option>
                  <option value="light_cloud">light_cloud</option>
                  <option value="heavy_backend">heavy_backend</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Monetization Model
                </span>
                <select
                  value={editMonetization}
                  onChange={(e) => setEditMonetization(e.target.value as MonetizationType)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="paid_upfront">paid_upfront</option>
                  <option value="subscription">subscription</option>
                  <option value="freemium_iap">freemium_iap</option>
                </select>
              </label>

              <label className="col-span-2 space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  App Description Snippet
                </span>
                <textarea
                  rows={3}
                  value={editSnippet}
                  onChange={(e) => setEditSnippet(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingApp(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
