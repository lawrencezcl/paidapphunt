import { FULL_CATALOG } from '../src/data/catalogLoader';
import { SEED_TEARDOWNS } from '../src/data/seedCatalog';
import { SEED_CASE_STUDIES } from '../src/data/seedCaseStudies';
import { isCountryCode, isPublishedTeardown } from '../src/lib/radar';
import {
  buildCaseStudySeo,
  buildStaticRouteSeo,
  buildTeardownSeo,
  DEFAULT_SITE_URL,
  injectSeoIntoHtml,
} from '../src/lib/seo';
import {
  enrichEditorialTeardown,
  synthesizeDetailedTeardown,
} from '../src/lib/teardownSynthesizer';
import {
  buildCaseArticle,
  buildMarketPageDocument,
  buildStaticArticle,
  buildTeardownArticle,
} from '../src/lib/staticContent';

interface PagesMiddlewareContext {
  request: Request;
  next: () => Promise<Response>;
}

const STATIC_EXT_RE =
  /\.(?:js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|json|xml|txt|map)$/i;

function shouldSkipSeoRewrite(pathname: string, method: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return true;
  if (
    pathname.startsWith('/api/') ||
    pathname === '/sitemap.xml' ||
    pathname === '/robots.txt' ||
    pathname === '/llms.txt' ||
    pathname.startsWith('/assets/') ||
    STATIC_EXT_RE.test(pathname)
  ) {
    return true;
  }
  return false;
}

const htmlHeaders = (extra?: Record<string, string>): Headers => {
  const headers = new Headers();
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=300, s-maxage=3600');
  for (const [key, value] of Object.entries(extra ?? {})) {
    headers.set(key, value);
  }
  return headers;
};

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const url = new URL(context.request.url);
  if (shouldSkipSeoRewrite(url.pathname, context.request.method)) {
    return context.next();
  }
  const pathname = url.pathname;

  // Static market hub pages (fully server-rendered, no SPA dependency).
  if (pathname.startsWith('/market/')) {
    const country = pathname.slice('/market/'.length).replace(/\/+$/, '').toLowerCase();
    if (isCountryCode(country)) {
      return new Response(buildMarketPageDocument(country, DEFAULT_SITE_URL), {
        status: 200,
        headers: htmlHeaders(),
      });
    }
  }

  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  const html = await response.text();

  if (pathname.startsWith('/teardown/')) {
    const slug = decodeURIComponent(pathname.slice('/teardown/'.length)).replace(
      /\/+$/,
      '',
    );
    const customTd = SEED_TEARDOWNS.find(
      (t) => t.slug === slug && isPublishedTeardown(t),
    );
    const app = customTd
      ? FULL_CATALOG.apps.find((a) => a.id === customTd.appId)
      : FULL_CATALOG.apps.find((a) => a.teardownSlug === slug);

    if (app) {
      const appRankings = FULL_CATALOG.rankings.filter((r) => r.appId === app.id);
      const teardown = customTd
        ? enrichEditorialTeardown(app, customTd, appRankings)
        : synthesizeDetailedTeardown(app, appRankings);
      const usRank =
        appRankings.find((r) => r.country === 'us' && r.price > 0) ??
        appRankings.find((r) => r.price > 0);

      const seo = buildTeardownSeo(app, teardown, usRank?.price, DEFAULT_SITE_URL);
      const articleHtml = buildTeardownArticle(app, teardown, usRank?.price);

      const rewritten = injectSeoIntoHtml(html, seo, articleHtml);
      return new Response(rewritten, { status: 200, headers: htmlHeaders() });
    }
  } else if (pathname.startsWith('/cases/')) {
    const slug = decodeURIComponent(pathname.slice('/cases/'.length)).replace(/\/+$/, '');
    const foundCase = SEED_CASE_STUDIES.find((c) => c.slug === slug);
    if (foundCase) {
      const seo = buildCaseStudySeo(foundCase, DEFAULT_SITE_URL);
      const articleHtml = buildCaseArticle(foundCase);
      const rewritten = injectSeoIntoHtml(html, seo, articleHtml);
      return new Response(rewritten, { status: 200, headers: htmlHeaders() });
    }
  }

  const seo = buildStaticRouteSeo(pathname, DEFAULT_SITE_URL);

  // Crawler-visible body copy for the high-authority index routes.
  const rewritten = injectSeoIntoHtml(html, seo, buildStaticArticle(pathname));
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return new Response(rewritten, {
      status: response.status,
      headers: htmlHeaders({ 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' }),
    });
  }
  return new Response(rewritten, { status: response.status, headers: htmlHeaders() });
}
