import type { AppRecord, IndieCaseStudy, TeardownRecord } from '../types/radar';

export const SITE_NAME = 'PaidAppHunt';
export const DEFAULT_SITE_URL = 'https://paidapphunt.icu';
export const DEFAULT_OG_IMAGE_PATH = '/og-image.png';

export interface RouteSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'article';
  ogImage: string;
  ogImageAlt: string;
  robots: string;
  publishedTime?: string;
  jsonLd: Record<string, unknown>;
}

/**
 * Normalizes and clamps page titles cleanly to avoid search snippet truncation.
 */
export function clampMetaTitle(raw: string, maxLen = 60): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Clamps meta descriptions cleanly at a word boundary within 120–160 characters.
 */
export function clampMetaDescription(raw: string, maxLen = 158): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function normalizeSiteOrigin(origin?: string): string {
  if (!origin) return DEFAULT_SITE_URL;
  return origin.replace(/\/+$/, '');
}

export function buildCanonicalUrl(pathname: string, origin?: string): string {
  const base = normalizeSiteOrigin(origin);
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const normalizedPath = cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, '');
  return `${base}${normalizedPath}`;
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildStaticRouteSeo(
  pathname: string,
  origin?: string,
): RouteSeoMetadata {
  const base = normalizeSiteOrigin(origin);
  const defaultOgImage = `${base}${DEFAULT_OG_IMAGE_PATH}`;
  const canonicalUrl = buildCanonicalUrl(pathname, base);

  if (pathname === '/insights') {
    const title = 'Paid App Market Intelligence Big Screen – PaidAppHunt';
    const description =
      'Interactive analytics dashboard across 1,000 paid iOS & Android apps: opportunity scatter matrix, category revenue breakdown, 6-market ARPU heatmap, and zombie cash cow radar.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt Paid App Market Intelligence Dashboard',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Insights',
                item: canonicalUrl,
              },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/teardowns') {
    const title = '1,000 Paid iOS & Android Teardowns – PaidAppHunt';
    const description =
      'Browse 1,000 reverse-engineered paid iOS & Android app teardowns with official screens, 1–2 star hijack opportunities, and open-source MVP blueprints.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt 1,000 Paid iOS & Android App Teardowns Library',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Teardowns',
                item: canonicalUrl,
              },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/cases') {
    const title = 'Indie Developer Success Case Studies – PaidAppHunt';
    const description =
      'Deep-dive case studies of profitable solo & indie app founders—monetization math, zero-CAC distribution playbooks, and tech stacks updated every 4 hours.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt Indie Developer Success Case Studies',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              { '@type': 'ListItem', position: 2, name: 'Indie Cases', item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/arsenal') {
    const title = 'GitHub Indie Arsenal for Paid Apps – PaidAppHunt';
    const description =
      'Explore battle-tested iOS Swift, Android Kotlin, SQLite, and paywall open-source repositories mapped directly to profitable paid app mechanics.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt GitHub Indie Arsenal',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              { '@type': 'ListItem', position: 2, name: 'Arsenal', item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/digest') {
    const title = 'Weekly Paid App Intelligence Digest – PaidAppHunt';
    const description =
      'Subscribe to Monday briefings covering newly charting paid iOS & Android apps, cross-region pricing gaps, and indie hijack playbooks.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt Weekly Paid-App Intelligence Digest',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              { '@type': 'ListItem', position: 2, name: 'Digest', item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/submit') {
    const title = 'Submit Your Paid App – PaidAppHunt';
    const description =
      'Submit your paid iOS or Android app to PaidAppHunt. Choose Free Queue, Fast-Track Listing ($29), or Homepage Featured + Newsletter placement.';
    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'Submit Your App to PaidAppHunt',
      robots: 'index, follow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            url: canonicalUrl,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${base}/` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
              { '@type': 'ListItem', position: 2, name: 'Submit', item: canonicalUrl },
            ],
          },
        ],
      },
    };
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return {
      title: 'Admin Editorial Studio – PaidAppHunt',
      description: 'Internal editorial publishing studio for PaidAppHunt teardowns.',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultOgImage,
      ogImageAlt: 'PaidAppHunt Admin Studio',
      robots: 'noindex, nofollow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'Admin Editorial Studio – PaidAppHunt',
        url: canonicalUrl,
      },
    };
  }

  const homeTitle = 'PaidAppHunt – Paid iOS & Android App Teardowns & Radar';
  const homeDescription =
    'Track 1,000 profitable paid iOS & Android apps across 6 markets, inspect 1–2 star hijack opportunities, and study open-source MVP blueprints on PaidAppHunt.';

  return {
    title: homeTitle,
    description: homeDescription,
    canonicalUrl: `${base}/`,
    ogType: 'website',
    ogImage: defaultOgImage,
    ogImageAlt: 'PaidAppHunt – 1,000 Paid iOS & Android App Teardowns & Indie Radar',
    robots: 'index, follow',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${base}/`,
          description: homeDescription,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${base}/teardowns?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'WebApplication',
          name: SITE_NAME,
          url: `${base}/`,
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'All',
          description: homeDescription,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
        {
          '@type': 'Organization',
          name: SITE_NAME,
          url: `${base}/`,
          logo: `${base}/favicon.svg`,
        },
      ],
    },
  };
}

export function buildTeardownSeo(
  app: AppRecord,
  teardown: Pick<
    TeardownRecord,
    'slug' | 'title' | 'tldrSummary' | 'publishedAt' | 'screenshots' | 'payReasonTags'
  >,
  priceUsd?: number,
  origin?: string,
): RouteSeoMetadata {
  const base = normalizeSiteOrigin(origin);
  const canonicalUrl = buildCanonicalUrl(`/teardown/${teardown.slug}`, base);
  const platformLabel = app.platform === 'android' ? 'Android' : 'iOS';

  const rawTitle = `${app.name} (${platformLabel}) Teardown – PaidAppHunt`;
  const title = clampMetaTitle(rawTitle, 60);

  const rawDesc =
    teardown.tldrSummary ||
    `Reverse-engineering ${app.name} (${platformLabel}, ${app.primaryGenre}) by ${app.developer}: monetization model, 1–2 star hijack angles, and indie MVP blueprint.`;
  const description = clampMetaDescription(rawDesc, 158);

  const ogImage =
    (teardown.screenshots && teardown.screenshots[0]) ||
    (app.screenshots && app.screenshots[0]) ||
    app.iconUrl ||
    `${base}${DEFAULT_OG_IMAGE_PATH}`;

  const softwareNode: Record<string, unknown> = {
    '@type': 'SoftwareApplication',
    name: app.name,
    operatingSystem: app.platform === 'android' ? 'Android' : 'iOS',
    applicationCategory: app.primaryGenre || 'UtilitiesApplication',
    author: {
      '@type': 'Organization',
      name: app.developer,
    },
    url: app.storeUrl || canonicalUrl,
  };

  if (app.averageRating > 0 && app.ratingCount > 0) {
    softwareNode.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(app.averageRating.toFixed(1)),
      ratingCount: app.ratingCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  if (typeof priceUsd === 'number' && priceUsd >= 0) {
    softwareNode.offers = {
      '@type': 'Offer',
      price: priceUsd.toFixed(2),
      priceCurrency: 'USD',
    };
  }

  return {
    title,
    description,
    canonicalUrl,
    ogType: 'article',
    ogImage,
    ogImageAlt: `${app.name} (${platformLabel}) teardown and screenshots on PaidAppHunt`,
    robots: 'index, follow',
    publishedTime: teardown.publishedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: teardown.title,
          description,
          url: canonicalUrl,
          datePublished: teardown.publishedAt,
          dateModified: teardown.publishedAt,
          image: [ogImage],
          keywords: (teardown.payReasonTags ?? []).join(', '),
          author: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${base}/`,
          },
          publisher: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${base}/`,
            logo: {
              '@type': 'ImageObject',
              url: `${base}/favicon.svg`,
            },
          },
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': canonicalUrl,
          },
          about: softwareNode,
        },
        softwareNode,
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
            {
              '@type': 'ListItem',
              position: 2,
              name: 'Teardowns',
              item: `${base}/teardowns`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: app.name,
              item: canonicalUrl,
            },
          ],
        },
      ],
    },
  };
}

export function buildCaseStudySeo(
  item: Pick<
    IndieCaseStudy,
    | 'slug'
    | 'title'
    | 'subtitle'
    | 'summary'
    | 'founderName'
    | 'productName'
    | 'category'
    | 'revenueLabel'
    | 'publishedAt'
    | 'techStack'
  >,
  origin?: string,
): RouteSeoMetadata {
  const base = normalizeSiteOrigin(origin);
  const canonicalUrl = buildCanonicalUrl(`/cases/${item.slug}`, base);
  const title = clampMetaTitle(`${item.productName} (${item.revenueLabel}) Case Study – PaidAppHunt`, 60);
  const description = clampMetaDescription(
    item.summary ||
      item.subtitle ||
      `How ${item.founderName} built ${item.productName} (${item.revenueLabel}): monetization math, growth playbook, and solo tech stack.`,
    158,
  );
  const ogImage = `${base}${DEFAULT_OG_IMAGE_PATH}`;

  return {
    title,
    description,
    canonicalUrl,
    ogType: 'article',
    ogImage,
    ogImageAlt: `${item.productName} indie developer case study on PaidAppHunt`,
    robots: 'index, follow',
    publishedTime: item.publishedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: item.title,
          description,
          url: canonicalUrl,
          datePublished: item.publishedAt,
          dateModified: item.publishedAt,
          image: [ogImage],
          keywords: [item.category, item.productName, ...item.techStack].join(', '),
          author: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${base}/`,
          },
          publisher: {
            '@type': 'Organization',
            name: SITE_NAME,
            url: `${base}/`,
            logo: { '@type': 'ImageObject', url: `${base}/favicon.svg` },
          },
          mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Radar', item: `${base}/` },
            { '@type': 'ListItem', position: 2, name: 'Indie Cases', item: `${base}/cases` },
            { '@type': 'ListItem', position: 3, name: item.productName, item: canonicalUrl },
          ],
        },
      ],
    },
  };
}

/**
 * Rewrites <head> SEO tags & JSON-LD inside an HTML document on the server/edge,
 * optionally injecting a crawler-readable static <article> after #root.
 *
 * The article is intentionally NOT wrapped in <noscript>: Googlebot may treat
 * noscript-only copy as hidden text after JS rendering, and AI crawlers that
 * skip rendering need the body present in the initial HTML. It renders as a
 * visible "static site copy" block below the SPA instead.
 */
export function injectSeoIntoHtml(
  html: string,
  meta: RouteSeoMetadata,
  bodyHtml?: string,
): string {
  const escTitle = escapeHtmlAttr(meta.title);
  const escDesc = escapeHtmlAttr(meta.description);
  const escCanonical = escapeHtmlAttr(meta.canonicalUrl);
  const escOgImage = escapeHtmlAttr(meta.ogImage);
  const escOgImageAlt = escapeHtmlAttr(meta.ogImageAlt);
  const escRobots = escapeHtmlAttr(meta.robots);
  const jsonLdStr = serializeJsonLd(meta.jsonLd);

  const seoBlock = [
    `<title>${escTitle}</title>`,
    `    <meta name="description" content="${escDesc}" />`,
    `    <meta name="robots" content="${escRobots}" />`,
    `    <link rel="canonical" href="${escCanonical}" />`,
    `    <meta property="og:site_name" content="${SITE_NAME}" />`,
    `    <meta property="og:type" content="${meta.ogType}" />`,
    `    <meta property="og:title" content="${escTitle}" />`,
    `    <meta property="og:description" content="${escDesc}" />`,
    `    <meta property="og:url" content="${escCanonical}" />`,
    `    <meta property="og:image" content="${escOgImage}" />`,
    `    <meta property="og:image:alt" content="${escOgImageAlt}" />`,
    meta.publishedTime
      ? `    <meta property="article:published_time" content="${escapeHtmlAttr(meta.publishedTime)}" />`
      : '',
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escTitle}" />`,
    `    <meta name="twitter:description" content="${escDesc}" />`,
    `    <meta name="twitter:image" content="${escOgImage}" />`,
    `    <meta name="twitter:image:alt" content="${escOgImageAlt}" />`,
    `    <script id="paidapphunt-jsonld" type="application/ld+json">${jsonLdStr}</script>`,
  ]
    .filter(Boolean)
    .join('\n');

  const markerRegex =
    /<!--\s*SEO_HEAD_START\s*-->[\s\S]*?<!--\s*SEO_HEAD_END\s*-->/;

  let result = markerRegex.test(html)
    ? html.replace(
        markerRegex,
        `<!-- SEO_HEAD_START -->\n    ${seoBlock}\n    <!-- SEO_HEAD_END -->`,
      )
    : html.replace('</head>', `    ${seoBlock}\n  </head>`);

  if (bodyHtml) {
    result = result.replace(
      '<div id="root"></div>',
      `<div id="root"></div>\n    ${bodyHtml}`,
    );
  }

  return result;
}

/**
 * Updates browser document <head> tags dynamically on SPA client-side navigation.
 */
export function applyDocumentSeo(meta: RouteSeoMetadata): void {
  if (typeof document === 'undefined') return;

  document.title = meta.title;

  const upsertMeta = (
    attr: 'name' | 'property',
    key: string,
    content: string | undefined,
  ) => {
    let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!content) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.robots);
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:type', meta.ogType);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', meta.canonicalUrl);
  upsertMeta('property', 'og:image', meta.ogImage);
  upsertMeta('property', 'og:image:alt', meta.ogImageAlt);
  upsertMeta('property', 'article:published_time', meta.publishedTime);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', meta.ogImage);
  upsertMeta('name', 'twitter:image:alt', meta.ogImageAlt);

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = meta.canonicalUrl;

  let ldScript = document.getElementById('paidapphunt-jsonld') as HTMLScriptElement | null;
  if (!ldScript) {
    ldScript = document.createElement('script');
    ldScript.id = 'paidapphunt-jsonld';
    ldScript.type = 'application/ld+json';
    document.head.appendChild(ldScript);
  }
  ldScript.textContent = JSON.stringify(meta.jsonLd);
}
