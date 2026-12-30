import { Bookmark, Globe2, List, Moon, Newspaper, Rocket, Search, Sun } from 'lucide-react';
import { COPY } from '../lib/i18n';
import { submitEnabled } from '../lib/monetize';
import type { ActiveTab, Locale } from '../types';

interface TopBarProps {
  activeTab: ActiveTab;
  locale: Locale;
  isDark: boolean;
  savedCount: number;
  countryCount: number;
  fetchedDate: string;
  onSelectTab: (tab: ActiveTab) => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSync: () => void;
}

export function TopBar({
  activeTab,
  locale,
  isDark,
  savedCount,
  countryCount,
  fetchedDate,
  onSelectTab,
  onToggleLocale,
  onToggleTheme,
  onOpenSearch,
  onOpenSync,
}: TopBarProps) {
  const t = COPY[locale];
  const showSubmit = submitEnabled();

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof Globe2; badge?: number }> = [
    { id: 'globe', label: t.navGlobe, icon: Globe2 },
    { id: 'directory', label: t.navDirectory, icon: List },
    { id: 'teardowns', label: t.navTeardown, icon: Newspaper },
    { id: 'search', label: t.navSearch, icon: Search },
    { id: 'saved', label: t.navSaved, icon: Bookmark, badge: savedCount > 0 ? savedCount : undefined },
    ...(showSubmit
      ? [{ id: 'submit' as ActiveTab, label: t.navSubmit, icon: Rocket }]
      : []),
  ];

  return (
    <header
      className="sticky top-0 z-30 h-14 border-b px-3 sm:px-5"
      style={{
        borderColor: 'var(--border)',
        background: 'var(--surface)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
      }}
    >
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-2 sm:gap-3">
        {/* Zone 1: Brand + Clickable Live Snapshot / Daily Sync pill */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('globe')}
            className="flex items-center gap-1.5 sm:gap-2 text-left whitespace-nowrap cursor-pointer"
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{
                background: 'var(--accent)',
                boxShadow: '0 0 12px var(--accent)',
              }}
              aria-hidden="true"
            />
            <span className="text-xs sm:text-sm font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
              {t.brand}
            </span>
          </button>

          {fetchedDate && (
            <button
              type="button"
              onClick={onOpenSync}
              className="hidden 2xl:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-mono-num whitespace-nowrap cursor-pointer transition-opacity hover:opacity-85"
              style={{
                borderColor: 'color-mix(in srgb, var(--good) 35%, transparent)',
                background: 'color-mix(in srgb, var(--good) 10%, transparent)',
                color: 'var(--good)',
              }}
              aria-label={t.syncDialogTitle}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--good)' }} />
              {fetchedDate} · {countryCount} {t.countriesSuffix}
            </button>
          )}
        </div>

        {/* Primary Navigation Tabs */}
        <nav
          aria-label="Primary"
          className="flex min-w-0 items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar rounded-xl p-0.5 sm:p-1"
          style={{ background: 'var(--surface-muted)' }}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={tab.label}
                title={tab.label}
                onClick={() => onSelectTab(tab.id)}
                className="inline-flex shrink-0 items-center gap-1 sm:gap-1.5 rounded-lg px-2 md:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                style={{
                  background: active ? 'var(--surface-solid)' : 'transparent',
                  color: active ? 'var(--fg)' : 'var(--fg-muted)',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden md:inline">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className="rounded-full px-1 py-0.5 text-[10px] font-mono-num font-semibold leading-none"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          <a
            href="/rankings/"
            className="hidden lg:inline-flex shrink-0 items-center rounded-lg px-1.5 xl:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap hover:opacity-85"
            style={{ color: 'var(--fg-muted)' }}
          >
            Top 500
          </a>
          <a
            href="/ppp/"
            className="hidden lg:inline-flex shrink-0 items-center rounded-lg px-1.5 xl:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap hover:opacity-85"
            style={{ color: 'var(--cool)' }}
          >
            PPP
          </a>
          <a
            href="/daily/"
            className="hidden xl:inline-flex shrink-0 items-center rounded-lg px-1.5 xl:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap hover:opacity-85"
            style={{ color: 'var(--fg-muted)' }}
          >
            {locale === 'zh' ? '日报' : 'Daily'}
          </a>
          <a
            href="/analytics/"
            className="hidden xl:inline-flex shrink-0 items-center rounded-lg px-1.5 xl:px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap hover:opacity-85"
            style={{ color: 'var(--fg-muted)' }}
          >
            {locale === 'zh' ? '分析' : 'Analytics'}
          </a>
        </nav>

        {/* Zone 3: Global Utilities (Search ⌘K, Language, Theme) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex h-8 w-8 md:w-auto items-center justify-center gap-2 rounded-lg border md:px-2.5 text-xs transition-colors whitespace-nowrap cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-muted)',
              color: 'var(--fg-muted)',
            }}
            aria-label={t.searchShort}
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.searchShort}</span>
            <kbd className="hidden lg:inline font-mono-num text-[11px] opacity-70">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={onToggleLocale}
            className="inline-flex h-8 items-center justify-center rounded-lg border px-2 sm:px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
            aria-label="Toggle language"
          >
            {locale === 'zh' ? 'EN' : '中'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
            aria-label={isDark ? t.themeToLight : t.themeToDark}
            title={isDark ? t.themeToLight : t.themeToDark}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
