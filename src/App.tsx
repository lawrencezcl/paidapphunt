import { ArrowUpRight, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminStudioView } from './components/AdminStudioView';
import { AnalyzeAppModal } from './components/AnalyzeAppModal';
import { ArsenalView } from './components/ArsenalView';
import { AuthModal } from './components/AuthModal';
import { CaseStudiesView } from './components/CaseStudiesView';
import { CaseStudyDetailView } from './components/CaseStudyDetailView';
import { CommandPalette } from './components/CommandPalette';
import { DigestView } from './components/DigestView';
import { IntelligenceDashboardView } from './components/IntelligenceDashboardView';
import { RadarView } from './components/RadarView';
import { TeardownDetailView } from './components/TeardownDetailView';
import { TeardownsDirectoryView } from './components/TeardownsDirectoryView';
import { TopBar, type ActiveRoute } from './components/TopBar';
import SubmitPage from './pages/SubmitPage';
import { useWatchlist } from './hooks/useWatchlist';
import { api } from './lib/api';
import type { Locale } from './lib/i18n';
import { applyDocumentSeo, buildStaticRouteSeo } from './lib/seo';
import type { AuthUser, CountryCode, SiteSettings } from './types/radar';

function parsePath(pathname: string): {
  route: ActiveRoute;
  teardownSlug: string | null;
  caseSlug: string | null;
} {
  if (pathname.startsWith('/teardown/')) {
    const slug = decodeURIComponent(pathname.slice('/teardown/'.length)).replace(
      /\/+$/,
      '',
    );
    if (slug) return { route: 'teardowns', teardownSlug: slug, caseSlug: null };
  }
  if (pathname.startsWith('/cases/')) {
    const slug = decodeURIComponent(pathname.slice('/cases/'.length)).replace(
      /\/+$/,
      '',
    );
    if (slug) return { route: 'cases', teardownSlug: null, caseSlug: slug };
  }
  if (pathname === '/cases') {
    return { route: 'cases', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/insights') {
    return { route: 'insights', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/teardowns') {
    return { route: 'teardowns', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/arsenal') {
    return { route: 'arsenal', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/digest') {
    return { route: 'digest', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/submit') {
    return { route: 'submit', teardownSlug: null, caseSlug: null };
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return { route: 'admin', teardownSlug: null, caseSlug: null };
  }
  return { route: 'radar', teardownSlug: null, caseSlug: null };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(
    () => window.location.pathname || '/',
  );
  const [locale, setLocale] = useState<Locale>('en');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const { savedIds, savedCount, isSaved, toggleSaved } = useWatchlist();

  // Auth & admin tokens kept strictly in React memory (never localStorage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [analyzeState, setAnalyzeState] = useState<{
    open: boolean;
    storeId: string;
    country: CountryCode;
  }>({ open: false, storeId: '', country: 'us' });

  const { route, teardownSlug, caseSlug } = parsePath(pathname);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Fetch public site settings (announcement bar, featured spotlight, default storefront)
  useEffect(() => {
    api
      .getSiteSettings()
      .then((res) => setSiteSettings(res.settings))
      .catch(() => {
        // Non-blocking fallback
      });
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (teardownSlug) {
      document.title = `${teardownSlug.split(/-(?:ios|aos)-/)[0]} Teardown – PaidAppHunt`;
      return;
    }
    if (caseSlug) {
      document.title = `${caseSlug} Case Study – PaidAppHunt`;
      return;
    }
    const origin =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    applyDocumentSeo(buildStaticRouteSeo(pathname, origin));
  }, [pathname, teardownSlug, caseSlug]);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSignOut = async () => {
    if (token) {
      api.logout(token).catch(() => {});
    }
    setUser(null);
    setToken(null);
  };

  const isWideWorkspace =
    !teardownSlug &&
    !caseSlug &&
    (route === 'radar' || route === 'insights' || route === 'cases' || route === 'admin');
  const showAnnouncement = Boolean(
    siteSettings?.announcementText?.trim() && !announcementDismissed && route !== 'admin',
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <TopBar
        activeRoute={route}
        locale={locale}
        user={user}
        onNavigate={navigate}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {showAnnouncement && siteSettings && (
        <div className="border-b border-blue-200/80 bg-blue-50/80 px-4 py-2 text-xs text-blue-950 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <a
              href={siteSettings.announcementHref || '/insights'}
              onClick={(e) => {
                if ((siteSettings.announcementHref || '').startsWith('/')) {
                  e.preventDefault();
                  navigate(siteSettings.announcementHref || '/insights');
                }
              }}
              className="inline-flex items-center gap-1.5 font-medium hover:underline"
            >
              <span>{siteSettings.announcementText}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
            </a>
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => setAnnouncementDismissed(true)}
              className="rounded p-0.5 text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/60"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <main
        className={
          isWideWorkspace
            ? 'w-full flex-1'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8'
        }
      >
        {teardownSlug ? (
          <TeardownDetailView
            slug={teardownSlug}
            locale={locale}
            user={user}
            token={token}
            isSaved={isSaved}
            onToggleSave={toggleSaved}
            onBack={() => navigate('/')}
            onNavigateArsenal={() => navigate('/arsenal')}
            onRequireAuth={() => setAuthModalOpen(true)}
            onRunLiveAudit={(storeId, country) =>
              setAnalyzeState({ open: true, storeId, country })
            }
          />
        ) : caseSlug ? (
          <CaseStudyDetailView
            slug={caseSlug}
            locale={locale}
            onBack={() => navigate('/cases')}
            onOpenCase={(slug) => navigate(`/cases/${slug}`)}
          />
        ) : route === 'cases' ? (
          <CaseStudiesView
            locale={locale}
            onOpenCase={(slug) => navigate(`/cases/${slug}`)}
          />
        ) : route === 'insights' ? (
          <IntelligenceDashboardView
            locale={locale}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
            onOpenCommandPalette={() => setCommandOpen(true)}
            onBackToRadar={() => navigate('/')}
          />
        ) : route === 'teardowns' ? (
          <TeardownsDirectoryView
            locale={locale}
            savedIds={savedIds}
            savedCount={savedCount}
            onToggleSave={toggleSaved}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
            onOpenAnalyze={() =>
              setAnalyzeState({ open: true, storeId: '', country: 'us' })
            }
          />
        ) : route === 'arsenal' ? (
          <ArsenalView
            locale={locale}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
          />
        ) : route === 'digest' ? (
          <DigestView
            locale={locale}
            user={user}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
          />
        ) : route === 'submit' ? (
          <SubmitPage />
        ) : route === 'admin' ? (
          <AdminStudioView
            adminToken={adminToken}
            onAdminTokenChange={setAdminToken}
            onOpenPublicTeardown={(slug) => navigate(`/teardown/${slug}`)}
            onSiteSettingsUpdated={(next) => {
              setSiteSettings(next);
              setAnnouncementDismissed(false);
            }}
          />
        ) : (
          <RadarView
            locale={locale}
            darkMode={darkMode}
            savedIds={savedIds}
            savedCount={savedCount}
            featuredAppSlug={siteSettings?.featuredAppSlug}
            defaultCountry={siteSettings?.defaultCountry}
            onToggleSave={toggleSaved}
            onToggleLocale={() =>
              setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))
            }
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
            onOpenInsights={() => navigate('/insights')}
            onOpenCommandPalette={() => setCommandOpen(true)}
            onOpenAnalyze={(storeId = '', country = 'us') =>
              setAnalyzeState({ open: true, storeId, country })
            }
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-[1520px] flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8 dark:text-slate-400">
          <p>© 2026 PaidAppHunt (paidapphunt.icu) · Global Paid App Intelligence for Indie Builders</p>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Radar
            </a>
            <a
              href="/insights"
              onClick={(e) => {
                e.preventDefault();
                navigate('/insights');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Insights
            </a>
            <a
              href="/teardowns"
              onClick={(e) => {
                e.preventDefault();
                navigate('/teardowns');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Teardowns
            </a>
            <a
              href="/cases"
              onClick={(e) => {
                e.preventDefault();
                navigate('/cases');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Cases
            </a>
            <a
              href="/arsenal"
              onClick={(e) => {
                e.preventDefault();
                navigate('/arsenal');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Arsenal
            </a>
            <a
              href="/digest"
              onClick={(e) => {
                e.preventDefault();
                navigate('/digest');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Digest
            </a>
            <a
              href="/submit"
              onClick={(e) => {
                e.preventDefault();
                navigate('/submit');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Submit App
            </a>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Admin
            </a>
            <a
              href="/sitemap.xml"
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Sitemap
            </a>
          </div>
        </div>
      </footer>

      <CommandPalette
        open={commandOpen}
        locale={locale}
        darkMode={darkMode}
        onClose={() => setCommandOpen(false)}
        onNavigate={navigate}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onToggleLocale={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
        onOpenAnalyze={() => setAnalyzeState({ open: true, storeId: '', country: 'us' })}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(authUser, authToken) => {
          setUser(authUser);
          setToken(authToken);
        }}
      />

      <AnalyzeAppModal
        open={analyzeState.open}
        defaultStoreId={analyzeState.storeId}
        defaultCountry={analyzeState.country}
        onClose={() => setAnalyzeState((prev) => ({ ...prev, open: false }))}
        onGenerated={(slug) => navigate(`/teardown/${slug}`)}
      />
    </div>
  );
}
