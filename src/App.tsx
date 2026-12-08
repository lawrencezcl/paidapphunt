import { useCallback, useEffect, useState } from 'react';
import { AdminStudioView } from './components/AdminStudioView';
import { AnalyzeAppModal } from './components/AnalyzeAppModal';
import { ArsenalView } from './components/ArsenalView';
import { AuthModal } from './components/AuthModal';
import { DigestView } from './components/DigestView';
import { RadarView } from './components/RadarView';
import { TeardownDetailView } from './components/TeardownDetailView';
import { TeardownsDirectoryView } from './components/TeardownsDirectoryView';
import { TopBar, type ActiveRoute } from './components/TopBar';
import { useWatchlist } from './hooks/useWatchlist';
import { api } from './lib/api';
import type { Locale } from './lib/i18n';
import type { AuthUser, CountryCode } from './types/radar';

function parsePath(pathname: string): {
  route: ActiveRoute;
  teardownSlug: string | null;
} {
  if (pathname.startsWith('/teardown/')) {
    const slug = decodeURIComponent(pathname.slice('/teardown/'.length)).replace(
      /\/+$/,
      '',
    );
    if (slug) return { route: 'teardowns', teardownSlug: slug };
  }
  if (pathname === '/teardowns') {
    return { route: 'teardowns', teardownSlug: null };
  }
  if (pathname === '/arsenal') {
    return { route: 'arsenal', teardownSlug: null };
  }
  if (pathname === '/digest') {
    return { route: 'digest', teardownSlug: null };
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return { route: 'admin', teardownSlug: null };
  }
  return { route: 'radar', teardownSlug: null };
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

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [analyzeState, setAnalyzeState] = useState<{
    open: boolean;
    storeId: string;
    country: CountryCode;
  }>({ open: false, storeId: '', country: 'us' });

  const { route, teardownSlug } = parsePath(pathname);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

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
    } else if (route === 'arsenal') {
      document.title = 'GitHub Indie Arsenal – PaidAppHunt';
    } else if (route === 'teardowns') {
      document.title = '1,000 Paid iOS & Android Teardowns – PaidAppHunt';
    } else if (route === 'digest') {
      document.title = 'Weekly Paid-App Digest – PaidAppHunt';
    } else if (route === 'admin') {
      document.title = 'Admin Editorial Studio – PaidAppHunt';
    } else {
      document.title = 'PaidAppHunt – 1,000 Paid iOS & Android App Teardowns & Indie Radar';
    }
  }, [route, teardownSlug]);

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

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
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
        ) : route === 'admin' ? (
          <AdminStudioView
            adminToken={adminToken}
            onAdminTokenChange={setAdminToken}
            onOpenPublicTeardown={(slug) => navigate(`/teardown/${slug}`)}
          />
        ) : (
          <RadarView
            locale={locale}
            darkMode={darkMode}
            savedIds={savedIds}
            savedCount={savedCount}
            onToggleSave={toggleSaved}
            onToggleLocale={() =>
              setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))
            }
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            onOpenTeardown={(slug) => navigate(`/teardown/${slug}`)}
            onOpenAnalyze={(storeId = '', country = 'us') =>
              setAnalyzeState({ open: true, storeId, country })
            }
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8 dark:text-slate-400">
          <p>© 2026 PaidAppHunt (paidapphunt.icu) · Global Paid App Intelligence for Indie Builders</p>
          <div className="flex items-center gap-5">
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
