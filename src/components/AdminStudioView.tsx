import {
  ArrowLeft,
  ArrowRight,
  Check,
  Database,
  ExternalLink,
  Eye,
  FileEdit,
  Globe,
  ImagePlus,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, type AdminTeardownItem } from '../lib/api';
import {
  ALLOWED_COUNTRIES,
  AUTH_WALL_MARKER,
  COUNTRY_META,
  estimateReadMinutes,
  isSafeHttpUrl,
  splitTeardownMarkdown,
} from '../lib/radar';
import type {
  AdminAuthStatus,
  AppRecord,
  BackendDependency,
  CountryCode,
  SiteSettings,
} from '../types/radar';
import { AppIcon } from './AppIcon';
import { ScreenshotGallery } from './ScreenshotGallery';
import { AdminCatalogPanel } from './admin/AdminCatalogPanel';
import { AdminCommunityPanel } from './admin/AdminCommunityPanel';
import { AdminOverviewPanel } from './admin/AdminOverviewPanel';
import { AdminPipelinesPanel } from './admin/AdminPipelinesPanel';
import { AdminSettingsPanel } from './admin/AdminSettingsPanel';

type AdminModule =
  | 'overview'
  | 'editorial'
  | 'catalog'
  | 'community'
  | 'pipelines'
  | 'settings';

interface AdminStudioViewProps {
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  onOpenPublicTeardown: (slug: string) => void;
  onSiteSettingsUpdated?: (next: SiteSettings) => void;
}

export function AdminStudioView({
  adminToken,
  onAdminTokenChange,
  onOpenPublicTeardown,
  onSiteSettingsUpdated,
}: AdminStudioViewProps) {
  const [activeModule, setActiveModule] = useState<AdminModule>('overview');
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [items, setItems] = useState<AdminTeardownItem[]>([]);
  const [catalogApps, setCatalogApps] = useState<AppRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'draft' | 'published'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // New AI Analysis bar
  const [analyzeStoreId, setAnalyzeStoreId] = useState('');
  const [analyzeCountry, setAnalyzeCountry] = useState<CountryCode>('us');
  const [analyzing, setAnalyzing] = useState(false);

  // Workbench editor state
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftTldr, setDraftTldr] = useState('');
  const [draftPersona, setDraftPersona] = useState('');
  const [draftMoat, setDraftMoat] = useState('');
  const [draftTagsText, setDraftTagsText] = useState('');
  const [draftDifficulty, setDraftDifficulty] = useState(4);
  const [draftMvpWeeks, setDraftMvpWeeks] = useState(3);
  const [draftBackend, setDraftBackend] = useState<BackendDependency>('local_only');
  const [draftScreenshots, setDraftScreenshots] = useState<string[]>([]);
  const [newShotUrl, setNewShotUrl] = useState('');
  const [draftMarkdown, setDraftMarkdown] = useState('');

  const [saving, setSaving] = useState(false);
  const [refreshingShots, setRefreshingShots] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Check admin auth status
  useEffect(() => {
    let active = true;
    setAuthLoading((prev) => (authStatus ? false : prev));
    api
      .getAdminStatus(adminToken)
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        if (!status.authenticated && adminToken) {
          onAdminTokenChange(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(
          err instanceof Error ? err.message : 'Unable to check admin status.',
        );
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken, onAdminTokenChange]);

  const loadWorkspace = useCallback(
    async (preferredId?: string) => {
      if (!adminToken) return;
      setLoadingList(true);
      try {
        const res = await api.getAdminTeardowns(adminToken);
        setItems(res.teardowns);
        setCatalogApps(res.catalogApps);
        setSelectedId((prev) => {
          if (preferredId && res.teardowns.some((t) => t.id === preferredId)) {
            return preferredId;
          }
          if (prev && res.teardowns.some((t) => t.id === prev)) {
            return prev;
          }
          return res.teardowns[0]?.id ?? null;
        });
      } catch (err) {
        setBanner({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Failed to load teardowns.',
        });
      } finally {
        setLoadingList(false);
      }
    },
    [adminToken],
  );

  useEffect(() => {
    if (authStatus?.authenticated && adminToken) {
      loadWorkspace();
    }
  }, [authStatus?.authenticated, adminToken, loadWorkspace]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  // Populate editor fields when selected teardown changes
  useEffect(() => {
    if (!selectedItem) return;
    setDraftTitle(selectedItem.title);
    setDraftTldr(selectedItem.tldrSummary);
    setDraftPersona(selectedItem.targetPersona);
    setDraftMoat(selectedItem.moatType);
    setDraftTagsText(selectedItem.payReasonTags.join(', '));
    setDraftDifficulty(selectedItem.app.soloBuildDifficulty);
    setDraftMvpWeeks(selectedItem.app.estimatedMvpWeeks);
    setDraftBackend(selectedItem.app.backendDependency);
    setDraftScreenshots(selectedItem.screenshots ?? []);
    setDraftMarkdown(selectedItem.markdownContent);
    setNewShotUrl('');
  }, [selectedItem]);

  const filteredItems = useMemo(() => {
    if (filterTab === 'all') return items;
    return items.filter((item) => item.status === filterTab);
  }, [items, filterTab]);

  const counts = useMemo(() => {
    const drafts = items.filter((i) => i.status === 'draft').length;
    const published = items.filter((i) => i.status === 'published').length;
    return { all: items.length, drafts, published };
  }, [items]);

  const unanalyzedApps = useMemo(() => {
    const analyzedIds = new Set(items.map((i) => i.appId));
    return catalogApps.filter((a) => !analyzedIds.has(a.id));
  }, [items, catalogApps]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authStatus?.requiresSetup && passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = authStatus?.requiresSetup
        ? await api.bootstrapAdmin(passcode)
        : await api.loginAdmin(passcode);
      onAdminTokenChange(res.token);
      setAuthStatus({ configured: true, requiresSetup: false, authenticated: true });
      setPasscode('');
      setConfirmPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminSignOut = async () => {
    if (adminToken) {
      await api.logoutAdmin(adminToken).catch(() => {});
    }
    onAdminTokenChange(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
  };

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !analyzeStoreId.trim()) return;
    setAnalyzing(true);
    setBanner(null);
    try {
      const res = await api.runAdminAnalysis(
        analyzeStoreId.trim(),
        analyzeCountry,
        adminToken,
      );
      setAnalyzeStoreId('');
      await loadWorkspace(res.teardown.id);
      setFilterTab('all');
      setBanner({
        kind: 'success',
        text: `AI analysis complete for "${res.teardown.app.name}" — saved as Draft for your review before publishing.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'AI analysis failed.',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async (nextStatus?: 'draft' | 'published') => {
    if (!adminToken || !selectedItem) return;
    setSaving(true);
    setBanner(null);
    try {
      const tags = draftTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await api.updateAdminTeardown(
        selectedItem.id,
        {
          status: nextStatus ?? selectedItem.status,
          title: draftTitle,
          tldrSummary: draftTldr,
          targetPersona: draftPersona,
          moatType: draftMoat,
          payReasonTags: tags,
          screenshots: draftScreenshots,
          markdownContent: draftMarkdown,
          soloBuildDifficulty: draftDifficulty,
          estimatedMvpWeeks: draftMvpWeeks,
          backendDependency: draftBackend,
        },
        adminToken,
      );

      setItems((prev) =>
        prev.map((item) => (item.id === res.teardown.id ? res.teardown : item)),
      );

      setBanner({
        kind: 'success',
        text:
          nextStatus === 'published'
            ? `Published "${res.teardown.app.name}" — now live on PaidAppHunt public Radar & Teardowns.`
            : nextStatus === 'draft'
              ? `Moved "${res.teardown.app.name}" back to Draft (hidden from public site).`
              : `Saved all editorial changes for "${res.teardown.app.name}".`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not save changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleStatus = async (item: AdminTeardownItem) => {
    if (!adminToken) return;
    const nextStatus = item.status === 'published' ? 'draft' : 'published';
    setBanner(null);
    try {
      const res = await api.updateAdminTeardown(
        item.id,
        { status: nextStatus },
        adminToken,
      );
      setItems((prev) =>
        prev.map((t) => (t.id === res.teardown.id ? res.teardown : t)),
      );
      setBanner({
        kind: 'success',
        text:
          nextStatus === 'published'
            ? `Published "${res.teardown.app.name}" to the live site.`
            : `Unpublished "${res.teardown.app.name}" (moved to Draft).`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Status update failed.',
      });
    }
  };

  const handleRefreshScreenshots = async () => {
    if (!adminToken || !selectedItem) return;
    setRefreshingShots(true);
    setBanner(null);
    try {
      const res = await api.refreshAdminScreenshots(
        selectedItem.id,
        analyzeCountry,
        adminToken,
      );
      setItems((prev) =>
        prev.map((t) => (t.id === res.teardown.id ? res.teardown : t)),
      );
      setDraftScreenshots(res.teardown.screenshots ?? []);
      setBanner({
        kind: 'success',
        text: `Fetched ${res.fetchedCount} official Apple App Store screenshots for ${res.teardown.app.name}.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch Apple screenshots.',
      });
    } finally {
      setRefreshingShots(false);
    }
  };

  const handleAddScreenshotUrl = () => {
    const clean = newShotUrl.trim();
    if (!isSafeHttpUrl(clean)) {
      setBanner({
        kind: 'error',
        text: 'Please enter a valid https:// image URL.',
      });
      return;
    }
    if (!draftScreenshots.includes(clean)) {
      setDraftScreenshots((prev) => [...prev, clean].slice(0, 8));
    }
    setNewShotUrl('');
    setBanner(null);
  };

  const moveScreenshot = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= draftScreenshots.length) return;
    setDraftScreenshots((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleDelete = async () => {
    if (!adminToken || !selectedItem) return;
    setDeleting(true);
    setBanner(null);
    try {
      await api.deleteAdminTeardown(selectedItem.id, adminToken);
      const remaining = items.filter((i) => i.id !== selectedItem.id);
      setItems(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setBanner({
        kind: 'success',
        text: `Removed teardown draft for "${selectedItem.app.name}".`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Checking Admin Studio session...
      </div>
    );
  }

  // Admin Gate (First-Run Setup or Sign In)
  if (!authStatus?.authenticated) {
    const isSetup = Boolean(authStatus?.requiresSetup);
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              {isSetup ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                PaidAppHunt Editorial Console
              </p>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                {isSetup ? 'Set Admin Passcode' : 'Admin Studio Sign In'}
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isSetup
              ? 'First-run setup: choose an admin passcode (min. 6 characters) to unlock AI teardown generation, full passage review, screenshot curation, and selective publishing.'
              : 'Enter your admin passcode to inspect AI draft analyses, curate App Store screenshots, and selectively publish teardowns to the live site.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-passcode"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {isSetup ? 'Create Admin Passcode' : 'Admin Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="At least 6 characters"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="admin-passcode-confirm"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Confirm Passcode
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            )}

            {authError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSetup ? 'Claim Admin & Enter Studio' : 'Unlock Admin Studio'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const previewSplit = splitTeardownMarkdown(draftMarkdown);

  const navModules: Array<{
    id: AdminModule;
    label: string;
    subtitle: string;
    meta?: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: 'overview',
      label: 'Operations Overview',
      subtitle: 'Live platform KPIs, one-click sync controls, and persisted admin audit trail.',
      icon: LayoutDashboard,
    },
    {
      id: 'editorial',
      label: 'Editorial Studio',
      subtitle: 'Run deep Gemini teardowns, curate store screenshots, edit markdown, and publish.',
      meta: `${counts.drafts}d / ${counts.published}p`,
      icon: FileEdit,
    },
    {
      id: 'catalog',
      label: 'App Catalog (1,000)',
      subtitle: 'Search, bulk-edit, adjust pricing & solo difficulty, or promote any app to Studio.',
      meta: `${catalogApps.length || 1000}`,
      icon: Database,
    },
    {
      id: 'community',
      label: 'Community & Users',
      subtitle: 'Moderate developer comments, inspect registered accounts, and export digest subscribers.',
      icon: Users,
    },
    {
      id: 'pipelines',
      label: 'Data Pipelines & Arsenal',
      subtitle: 'Trigger per-country Apple RSS ingestion and manage GitHub Indie Arsenal repositories.',
      icon: Wrench,
    },
    {
      id: 'settings',
      label: 'Site Settings',
      subtitle: 'Configure Auth Wall gating, featured Radar spotlight, site announcement, and security.',
      icon: Settings,
    },
  ];

  const currentModule =
    navModules.find((m) => m.id === activeModule) ?? navModules[0];

  const handlePromotedFromCatalog = async (promoted: AdminTeardownItem) => {
    await loadWorkspace(promoted.id);
    setFilterTab('all');
    setActiveModule('editorial');
    setBanner({
      kind: 'success',
      text: `Promoted "${promoted.app.name}" into Editorial Studio. Edit copy or screenshots and click Save to customize.`,
    });
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-[1600px] flex-col lg:flex-row">
      {/* Persistent 240px Enterprise Operations Left Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-blue-600 uppercase dark:text-blue-400">
            <ShieldCheck className="h-4 w-4" />
            <span>PaidAppHunt Ops</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Enterprise Admin Console
          </p>
        </div>

        <nav aria-label="Admin Console modules" className="flex-1 space-y-1 p-3">
          {navModules.map((mod) => {
            const Icon = mod.icon;
            const active = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveModule(mod.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{mod.label}</span>
                </span>
                {mod.meta && (
                  <span
                    className={`shrink-0 font-mono text-[10px] tabular-nums ${
                      active ? 'text-slate-300 dark:text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {mod.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={handleAdminSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock Admin Console
          </button>
        </div>
      </aside>

      {/* Main Operations Viewport */}
      <div className="min-w-0 flex-1 bg-slate-50 dark:bg-slate-950">
        {/* Mobile Module Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden dark:border-slate-800 dark:bg-slate-900">
          {navModules.map((mod) => {
            const active = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveModule(mod.id)}
                className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {mod.label}
              </button>
            );
          })}
        </div>

        {/* Contextual Breadcrumb Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div>
            <p className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Admin Console / {currentModule.label}
            </p>
            <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              {currentModule.label}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {currentModule.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleAdminSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock
          </button>
        </header>

        <div className="p-4 sm:p-6">
          {activeModule === 'overview' && adminToken && (
            <AdminOverviewPanel
              adminToken={adminToken}
              onNavigateModule={(mod) => setActiveModule(mod)}
            />
          )}

          {activeModule === 'catalog' && adminToken && (
            <AdminCatalogPanel
              adminToken={adminToken}
              onPromotedToEditorial={handlePromotedFromCatalog}
            />
          )}

          {activeModule === 'community' && adminToken && (
            <AdminCommunityPanel adminToken={adminToken} />
          )}

          {activeModule === 'pipelines' && adminToken && (
            <AdminPipelinesPanel adminToken={adminToken} />
          )}

          {activeModule === 'settings' && adminToken && (
            <AdminSettingsPanel
              adminToken={adminToken}
              onSiteSettingsUpdated={onSiteSettingsUpdated}
            />
          )}

          {activeModule === 'editorial' && (
            <div className="space-y-6">
              {/* Run New Deep AI Analysis Panel */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <form
          onSubmit={handleRunAnalysis}
          className="flex flex-col gap-4 lg:flex-row lg:items-end"
        >
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="admin-analyze-id"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Run New Deep AI Analysis (Saves as Draft First)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="admin-analyze-id"
                type="text"
                inputMode="numeric"
                value={analyzeStoreId}
                onChange={(e) => setAnalyzeStoreId(e.target.value)}
                placeholder="Numeric iOS App Store ID (e.g. 885697368 for Halide)"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <select
                aria-label="Storefront country"
                value={analyzeCountry}
                onChange={(e) => setAnalyzeCountry(e.target.value as CountryCode)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                {ALLOWED_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {COUNTRY_META[c].code} · {COUNTRY_META[c].nameEn}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={analyzing || !analyzeStoreId.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {analyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {analyzing ? 'Analyzing with Gemini...' : 'Analyze to Draft'}
              </button>
            </div>
          </div>

          {unanalyzedApps.length > 0 && (
            <div className="space-y-1.5 lg:max-w-sm">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Quick-pick unanalyzed chart apps:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {unanalyzedApps.slice(0, 4).map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setAnalyzeStoreId(app.storeId)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {app.name.split(':')[0].split('-')[0].trim()} ({app.storeId})
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </section>

      {banner && (
        <div
          role={banner.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            banner.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 2-Pane Editorial Studio */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Draft & Published Queue */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="inline-flex w-full rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'draft', label: `Drafts (${counts.drafts})` },
                { id: 'published', label: `Published (${counts.published})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  filterTab === tab.id
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {loadingList ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading editorial queue...
              </div>
            ) : filteredItems.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No teardowns match this filter.
              </p>
            ) : (
              filteredItems.map((item) => {
                const active = item.id === selectedId;
                const isPublished = item.status === 'published';
                return (
                  <div
                    key={item.id}
                    className={`p-4 transition-colors ${
                      active
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <AppIcon
                        name={item.app.name}
                        iconUrl={item.app.iconUrl}
                        accent={item.app.iconAccent}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold text-slate-950 dark:text-white">
                            {item.app.name}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-semibold uppercase tracking-wide shrink-0 ${
                              isPublished
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isPublished ? 'LIVE' : 'DRAFT'}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                          {item.title}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {item.screenshots?.length ?? 0} screens ·{' '}
                          {estimateReadMinutes(item.markdownContent)}m read · Diff{' '}
                          {item.app.soloBuildDifficulty}/10
                        </p>
                      </div>
                    </button>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <span className="font-mono text-[11px] text-slate-400">
                        ID {item.app.storeId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickToggleStatus(item)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isPublished
                            ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {isPublished ? 'Unpublish' : 'Publish Live'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Editorial Workbench */}
        <section className="lg:col-span-8">
          {!selectedItem ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Select a teardown from the queue or run a new AI analysis above.
            </div>
          ) : (
            <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              {/* Workbench Action Header */}
              <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <div className="flex items-center gap-3.5 min-w-0">
                  <AppIcon
                    name={selectedItem.app.name}
                    iconUrl={selectedItem.app.iconUrl}
                    accent={selectedItem.app.iconAccent}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span
                        className={`font-mono font-bold uppercase ${
                          selectedItem.status === 'published'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {selectedItem.status === 'published'
                          ? 'Published Live'
                          : 'Draft (Hidden from Public)'}
                      </span>{' '}
                      · Model{' '}
                      <span className="font-mono">
                        {selectedItem.aiModel || 'gemini-4-hydrogen'}
                      </span>
                    </p>
                    <h2 className="truncate text-lg font-extrabold text-slate-950 dark:text-white">
                      {selectedItem.app.name}
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Draft
                  </button>

                  {selectedItem.status === 'published' ? (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('draft')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                      >
                        Move to Draft
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPublicTeardown(selectedItem.slug)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        View Live
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave('published')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Globe className="h-3.5 w-3.5" />
                      )}
                      Publish to Live Site
                    </button>
                  )}
                </div>
              </div>

              {/* Section A: App Store Screenshots Curator */}
              <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      App Store Screenshots ({draftScreenshots.length})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Displayed in the Featured Spotlight, Teardowns Directory, and interactive Teardown Gallery.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={refreshingShots}
                    onClick={handleRefreshScreenshots}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingShots ? 'animate-spin' : ''}`}
                    />
                    Fetch Official Apple Screenshots
                  </button>
                </div>

                {draftScreenshots.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {draftScreenshots.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="aspect-[9/16] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                          <img
                            src={url}
                            alt={`${selectedItem.app.name} screen ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover object-top"
                          />
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5 dark:border-slate-800">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveScreenshot(idx, -1)}
                              aria-label="Move screenshot left"
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draftScreenshots.length - 1}
                              onClick={() => moveScreenshot(idx, 1)}
                              aria-label="Move screenshot right"
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftScreenshots((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            aria-label="Remove screenshot"
                            className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No screenshots attached yet. Click &ldquo;Fetch Official Apple Screenshots&rdquo; or add a custom URL below.
                  </p>
                )}

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <ImagePlus className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="url"
                      value={newShotUrl}
                      onChange={(e) => setNewShotUrl(e.target.value)}
                      placeholder="Add custom HTTPS screenshot URL..."
                      className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddScreenshotUrl}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>

              {/* Section B: Editorial Metadata */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-edit-title"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Teardown Headline
                  </label>
                  <input
                    id="admin-edit-title"
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-edit-tldr"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    TL;DR Executive Summary
                  </label>
                  <textarea
                    id="admin-edit-tldr"
                    rows={2}
                    value={draftTldr}
                    onChange={(e) => setDraftTldr(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-edit-persona"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Target Persona
                  </label>
                  <textarea
                    id="admin-edit-persona"
                    rows={2}
                    value={draftPersona}
                    onChange={(e) => setDraftPersona(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-edit-moat"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Defensible Moat
                  </label>
                  <textarea
                    id="admin-edit-moat"
                    rows={2}
                    value={draftMoat}
                    onChange={(e) => setDraftMoat(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="admin-edit-diff"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Solo Diff (1-10)
                    </label>
                    <input
                      id="admin-edit-diff"
                      type="number"
                      min={1}
                      max={10}
                      value={draftDifficulty}
                      onChange={(e) => setDraftDifficulty(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-edit-weeks"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      MVP Weeks
                    </label>
                    <input
                      id="admin-edit-weeks"
                      type="number"
                      min={1}
                      max={52}
                      value={draftMvpWeeks}
                      onChange={(e) => setDraftMvpWeeks(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-edit-backend"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Backend
                    </label>
                    <select
                      id="admin-edit-backend"
                      value={draftBackend}
                      onChange={(e) =>
                        setDraftBackend(e.target.value as BackendDependency)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="local_only">Local-Only</option>
                      <option value="light_cloud">Light Cloud</option>
                      <option value="heavy_backend">Heavy</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-edit-tags"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Pay Reason Tags (comma-separated)
                  </label>
                  <input
                    id="admin-edit-tags"
                    type="text"
                    value={draftTagsText}
                    onChange={(e) => setDraftTagsText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {/* Section C: Full AI Analysis Passage (Edit Markdown / Live Rendered Preview) */}
              <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      Full AI Reverse-Engineering Passage (Sections 1–5)
                    </h3>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      {draftMarkdown.trim().split(/\s+/).filter(Boolean).length} words ·{' '}
                      {estimateReadMinutes(draftMarkdown)} min read · Auth split marker{' '}
                      {draftMarkdown.includes(AUTH_WALL_MARKER) ? 'present' : 'missing'}
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => setEditorMode('edit')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        editorMode === 'edit'
                          ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <FileEdit className="h-3.5 w-3.5" />
                      Edit Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode('preview')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        editorMode === 'preview'
                          ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Full Passage Preview
                    </button>
                  </div>
                </div>

                {editorMode === 'edit' ? (
                  <textarea
                    aria-label="Full AI analysis markdown passage"
                    rows={18}
                    value={draftMarkdown}
                    onChange={(e) => setDraftMarkdown(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                ) : (
                  <div className="space-y-6 rounded-xl border border-slate-200 bg-slate-50/50 p-6 dark:border-slate-800 dark:bg-slate-950/50">
                    <ScreenshotGallery
                      appName={selectedItem.app.name}
                      screenshots={draftScreenshots}
                      compact
                    />

                    <div className="teardown-prose text-slate-800 dark:text-slate-200">
                      <Markdown remarkPlugins={[remarkGfm]} skipHtml>
                        {previewSplit.publicMarkdown}
                      </Markdown>
                    </div>

                    {previewSplit.hasGate && (
                      <div className="flex items-center gap-3 py-2 text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                        <span className="h-px flex-1 border-t border-dashed border-blue-400" />
                        <span>AUTH WALL SPLIT (Gated for signed-in builders)</span>
                        <span className="h-px flex-1 border-t border-dashed border-blue-400" />
                      </div>
                    )}

                    {previewSplit.gatedMarkdown && (
                      <div className="teardown-prose text-slate-800 dark:text-slate-200">
                        <Markdown remarkPlugins={[remarkGfm]} skipHtml>
                          {previewSplit.gatedMarkdown}
                        </Markdown>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Section D: Extracted Pain Points Summary + Delete */}
              <div className="flex flex-col gap-4 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span>
                    {selectedItem.painPoints.length} structured pain-point hijack angles ·{' '}
                    {selectedItem.techStack.matchedGithubRepos.length} matched GitHub repos
                  </span>
                </div>

                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-red-600 hover:underline disabled:opacity-50 sm:self-auto dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Teardown
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
