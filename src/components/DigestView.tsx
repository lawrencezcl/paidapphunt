import { CheckCircle2, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../lib/radar';
import type { AuthUser, CountryCode, NewsletterPreference } from '../types/radar';

interface DigestViewProps {
  locale: Locale;
  user: AuthUser | null;
  onOpenTeardown: (slug: string) => void;
}

export function DigestView({ locale, user, onOpenTeardown }: DigestViewProps) {
  const t = COPY[locale];
  const [email, setEmail] = useState(user?.email ?? '');
  const [countries, setCountries] = useState<CountryCode[]>(['us', 'jp', 'de']);
  const [onlyLocalFirst, setOnlyLocalFirst] = useState(true);
  const [subscriberCount, setSubscriberCount] = useState(412);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState<NewsletterPreference | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getNewsletterStats()
      .then((res) => setSubscriberCount(res.subscriberCount))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user, email]);

  const toggleCountry = (code: CountryCode) => {
    setCountries((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.subscribeNewsletter(email, countries, onlyLocalFirst);
      setSaved(res.subscription);
      setSubscriberCount(res.subscriberCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subscription failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      <section className="lg:col-span-7 space-y-6">
        <div className="space-y-2.5 border-b border-slate-200 pb-6 dark:border-slate-800">
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
            Sent Mondays 08:00 UTC · {subscriberCount} indie builders subscribed
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
            {t.digestTitle}
          </h1>
          <p className="text-base leading-relaxed text-slate-600 dark:text-slate-400">
            {t.digestSubtitle}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <label
              htmlFor="digest-email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Delivery Email
            </label>
            <input
              id="digest-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="founder@yourdomain.dev"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Markets to Track
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALLOWED_COUNTRIES.map((code) => {
                const active = countries.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCountry(code)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    {COUNTRY_META[code].code} · {COUNTRY_META[code].nameEn}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyLocalFirst}
              onChange={(e) => setOnlyLocalFirst(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              Prioritize <span className="font-semibold">Local-Only / Zero-Backend</span> paid utilities (solo difficulty ≤ 4)
            </span>
          </label>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          {saved && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Subscription saved for {saved.email}</p>
                <p className="mt-0.5">
                  Tracking {saved.focusCountries.map((c) => c.toUpperCase()).join(', ')}
                  {saved.onlyLocalFirstApps ? ' · Local-Only priority enabled' : ''}
                </p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-600 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Mail className="h-4 w-4" />
            {submitting ? 'Saving...' : 'Subscribe Free to Weekly Digest'}
          </button>
        </form>
      </section>

      <aside className="lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
            Issue Preview · Week 49, 2026
          </p>
          <h2 className="text-base font-bold text-slate-950 dark:text-white">
            3 Arbitrage Signals Inside Monday&apos;s Brief
          </h2>
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <li className="py-3 space-y-1">
              <button
                type="button"
                onClick={() => onOpenTeardown('moneystats-ios-1059922058')}
                className="font-semibold text-slate-950 hover:text-blue-600 text-left dark:text-white dark:hover:text-blue-400"
              >
                01. MoneyStats hits #1 DE / #4 GB with zero bank logins
              </button>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Completely uncontested in JP and US. Pair offline forecasting with Apple Pay Shortcuts automation.
              </p>
            </li>
            <li className="py-3 space-y-1">
              <button
                type="button"
                onClick={() => onOpenTeardown('ankimobile-ios-373493387')}
                className="font-semibold text-slate-950 hover:text-blue-600 text-left dark:text-white dark:hover:text-blue-400"
              >
                02. AnkiMobile holds #1 JP at ¥4,000 ($24.99)
              </button>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Commuters beg for hands-free AirPods voice recall over existing .apkg SQLite decks.
              </p>
            </li>
            <li className="py-3 space-y-1">
              <button
                type="button"
                onClick={() => onOpenTeardown('autosleep-ios-1164801111')}
                className="font-semibold text-slate-950 hover:text-blue-600 text-left dark:text-white dark:hover:text-blue-400"
              >
                03. Shift-worker sleep gap exposed in AutoSleep 1★ reviews
              </button>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Native watchOS 9+ sleep stages remove the ML barrier—build a calm 2-week MVP.
              </p>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
