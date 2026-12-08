import { Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../lib/radar';
import type { CountryCode } from '../types/radar';

interface AnalyzeAppModalProps {
  open: boolean;
  defaultStoreId?: string;
  defaultCountry?: CountryCode;
  onClose: () => void;
  onGenerated: (slug: string) => void;
}

const QUICK_PICKS = [
  { name: 'Procreate Pocket', id: '916366645' },
  { name: 'Goodnotes 6', id: '1444383602' },
  { name: 'Halide Mark II', id: '885697368' },
  { name: 'LumaFusion', id: '1062022008' },
];

export function AnalyzeAppModal({
  open,
  defaultStoreId = '',
  defaultCountry = 'us',
  onClose,
  onGenerated,
}: AnalyzeAppModalProps) {
  const [storeId, setStoreId] = useState(defaultStoreId);
  const [country, setCountry] = useState<CountryCode>(defaultCountry);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = storeId.replace(/^id/i, '').trim();
    if (!/^\d{5,15}$/.test(cleaned)) {
      setError('Enter a numeric iOS App Store ID (for example: 916366645).');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const result = await api.generateTeardown(cleaned, country);
      onGenerated(result.slug);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate live teardown.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analyze-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="analyze-modal-title"
              className="text-lg font-bold tracking-tight text-slate-950 dark:text-white"
            >
              Run Live Reverse-Engineering Teardown
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Fetches live iTunes Lookup metadata + 1–5 star Apple Reviews RSS, then runs two-stage Gemini search-grounded teardown synthesis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close analyzer dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="analyze-store-id"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                iOS App Store ID
              </label>
              <input
                id="analyze-store-id"
                type="text"
                required
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                placeholder="e.g. 916366645"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="analyze-country"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Storefront
              </label>
              <select
                id="analyze-country"
                value={country}
                onChange={(e) => setCountry(e.target.value as CountryCode)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {ALLOWED_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {COUNTRY_META[c].code} — {COUNTRY_META[c].nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quick-select unanalyzed charting apps:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK_PICKS.map((pick) => (
                <button
                  key={pick.id}
                  type="button"
                  onClick={() => setStoreId(pick.id)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {pick.name} <span className="font-mono text-slate-400">{pick.id}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Analyzing via Apple + Gemini...' : 'Generate Teardown'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
