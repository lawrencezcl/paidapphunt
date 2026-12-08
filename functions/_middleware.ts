import { FULL_CATALOG } from '../src/data/catalogLoader';
import { SEED_TEARDOWNS } from '../src/data/seedCatalog';
import { SEED_CASE_STUDIES } from '../src/data/seedCaseStudies';
import { isPublishedTeardown, splitTeardownMarkdown } from '../src/lib/radar';
import {
  buildCaseStudySeo,
  buildStaticRouteSeo,
  buildTeardownSeo,
  DEFAULT_SITE_URL,
  escapeHtmlAttr,
  injectSeoIntoHtml,
} from '../src/lib/seo';
import {
  enrichEditorialTeardown,
  synthesizeDetailedTeardown,
} from '../src/lib/teardownSynthesizer';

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
    pathname.startsWith('/assets/') ||
    STATIC_EXT_RE.test(pathname)
  ) {
    return true;
  }
  return false;
}

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const url = new URL(context.request.url);
  if (shouldSkipSeoRewrite(url.pathname, context.request.method)) {
    return context.next();
  }

  const response = await context.next();
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  const html = await response.text();
  const pathname = url.pathname;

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
      const { publicMarkdown } = splitTeardownMarkdown(teardown.markdownContent);
      const noscriptHtml = `<main style="max-width:760px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif"><h1>${escapeHtmlAttr(teardown.title)}</h1><p>${escapeHtmlAttr(teardown.tldrSummary)}</p><p>${escapeHtmlAttr(app.developer)} · ${escapeHtmlAttr(app.primaryGenre)} · ${app.platform === 'android' ? 'Android' : 'iOS'}</p><pre style="white-space:pre-wrap;font-family:inherit">${escapeHtmlAttr(publicMarkdown.slice(0, 2400))}</pre></main>`;

      const rewritten = injectSeoIntoHtml(html, seo, noscriptHtml);
      const headers = new Headers(response.headers);
      headers.set('content-type', 'text/html; charset=utf-8');
      headers.set('cache-control', 'public, max-age=300, s-maxage=3600');
      return new Response(rewritten, { status: 200, headers });
    }
  } else if (pathname.startsWith('/cases/')) {
    const slug = decodeURIComponent(pathname.slice('/cases/'.length)).replace(/\/+$/, '');
    const foundCase = SEED_CASE_STUDIES.find((c) => c.slug === slug);
    if (foundCase) {
      const seo = buildCaseStudySeo(foundCase, DEFAULT_SITE_URL);
      const noscriptHtml = `<main style="max-width:760px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif"><h1>${escapeHtmlAttr(foundCase.title)}</h1><p>${escapeHtmlAttr(foundCase.summary)}</p><p>${escapeHtmlAttr(foundCase.founderName)} · ${escapeHtmlAttr(foundCase.productName)} · ${escapeHtmlAttr(foundCase.revenueLabel)}</p></main>`;
      const rewritten = injectSeoIntoHtml(html, seo, noscriptHtml);
      const headers = new Headers(response.headers);
      headers.set('content-type', 'text/html; charset=utf-8');
      headers.set('cache-control', 'public, max-age=300, s-maxage=3600');
      return new Response(rewritten, { status: 200, headers });
    }
  }

  const seo = buildStaticRouteSeo(pathname, DEFAULT_SITE_URL);
  const rewritten = injectSeoIntoHtml(html, seo);
  const headers = new Headers(response.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    headers.set('x-robots-tag', 'noindex, nofollow');
    headers.set('cache-control', 'no-store');
  } else {
    headers.set('cache-control', 'public, max-age=300, s-maxage=3600');
  }
  return new Response(rewritten, { status: response.status, headers });
}
