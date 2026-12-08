import { KeyRound, Loader2, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../../lib/radar';
import type { CountryCode, SiteSettings } from '../../types/radar';

interface AdminSettingsPanelProps {
  adminToken: string;
  onSiteSettingsUpdated?: (next: SiteSettings) => void;
}

export function AdminSettingsPanel({
  adminToken,
  onSiteSettingsUpdated,
}: AdminSettingsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [authWallEnabled, setAuthWallEnabled] = useState(true);
  const [featuredAppSlug, setFeaturedAppSlug] = useState('');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>('us');
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementHref, setAnnouncementHref] = useState('/insights');
  const [seoTagline, setSeoTagline] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getSiteSettings()
      .then((res) => {
        if (!active) return;
        const s = res.settings;
        setAuthWallEnabled(s.authWallEnabled);
        setFeaturedAppSlug(s.featuredAppSlug);
        setDefaultCountry(s.defaultCountry);
        setAnnouncementText(s.announcementText);
        setAnnouncementHref(s.announcementHref);
        setSeoTagline(s.seoTagline);
        setUpdatedAt(s.updatedAt);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await api.updateAdminSettings(
        {
          authWallEnabled,
          featuredAppSlug,
          defaultCountry,
          announcementText,
          announcementHref,
          seoTagline,
          newPasscode: newPasscode.trim() || undefined,
        },
        adminToken,
      );
      setUpdatedAt(res.settings.updatedAt);
      setNewPasscode('');
      onSiteSettingsUpdated?.(res.settings);
      setNotice({
        kind: 'success',
        text: 'Site settings saved and applied live across paidapphunt.icu.',
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading site configuration...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="max-w-3xl space-y-6">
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

      {/* Monetization & Growth Gate Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Access Control & Growth Levers
          </h2>
        </div>

        <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Soft Auth Wall on Teardown Sections 4–6
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              When enabled, guests read Sections 1–3 (SEO indexable) and sign in free to unlock 1–2★ pain-point hijacks & SQLite schemas. Turn off for open launch promos.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={authWallEnabled}
            onClick={() => setAuthWallEnabled((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
              authWallEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                authWallEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Default Radar Storefront
            </span>
            <select
              value={defaultCountry}
              onChange={(e) => setDefaultCountry(e.target.value as CountryCode)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {ALLOWED_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {COUNTRY_META[c].code} · {COUNTRY_META[c].nameEn} ({COUNTRY_META[c].currency})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Featured Radar Spotlight Slug
            </span>
            <input
              type="text"
              value={featuredAppSlug}
              onChange={(e) => setFeaturedAppSlug(e.target.value)}
              placeholder="autosleep-track-sleep-on-watch-1164801111"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
        </div>
      </section>

      {/* Sitewide Announcement & SEO Tagline */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Sitewide Announcement Bar & SEO Copy
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Leave announcement text blank to hide the top notice strip across public pages.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
          <label className="space-y-1 sm:col-span-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Announcement Text
            </span>
            <input
              type="text"
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
              placeholder="e.g. New: Explore the 1,000-App Market Intelligence Big Screen →"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Target Route / URL
            </span>
            <input
              type="text"
              value={announcementHref}
              onChange={(e) => setAnnouncementHref(e.target.value)}
              placeholder="/insights"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1 sm:col-span-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Global SEO Positioning Tagline
            </span>
            <input
              type="text"
              value={seoTagline}
              onChange={(e) => setSeoTagline(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>
        </div>
      </section>

      {/* Admin Security Passcode Rotation */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Security & Admin Passcode Rotation
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Optional: enter a new 6+ character passcode to rotate the scrypt-hashed studio credential. Leave blank to keep current passcode.
        </p>

        <div className="mt-3 max-w-sm text-xs">
          <input
            type="password"
            value={newPasscode}
            onChange={(e) => setNewPasscode(e.target.value)}
            placeholder="New Admin Passcode (optional)"
            autoComplete="new-password"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        <span className="font-mono text-[11px] text-slate-500">
          Last updated: {updatedAt ? updatedAt.slice(0, 19).replace('T', ' ') : '—'}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving Configuration...' : 'Save Site Configuration'}
        </button>
      </div>
    </form>
  );
}
