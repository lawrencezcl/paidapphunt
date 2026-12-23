import fs from 'node:fs';
import path from 'node:path';

/**
 * PaidAppHunt v2 — Build-time Static Rendering (SSG)
 *
 * Runs after `vite build` and writes crawler-readable landing pages into dist/:
 *   - /market/<cc>   × 40   — per-country App Store Top Paid hubs (ItemList JSON-LD)
 *   - /app/<id>      × ~200 — per-app geo snapshot pages (SoftwareApplication JSON-LD)
 *   - /sitemap.xml          — home + 40 markets + app pages + /submit (lastmod = data date)
 *   - /llms.txt             — LLM/AI crawler site guide
 *
 * The interactive SPA stays untouched; Cloudflare Pages serves these static
 * assets before the /* → /index.html SPA fallback in _redirects.
 */

const SITE_URL = (process.env.VITE_SITE_URL || 'https://paidapphunt.icu').replace(/\/+$/, '');
const DATA_FILE = path.resolve('public/data/global-charts.json');
const DIST_DIR = path.resolve('dist');
const TOP_APPS_LIMIT = 200;
const MARKET_TOP_N = 10;

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function clampText(raw, maxLen) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = (lastSpace > maxLen / 3 ? cut.slice(0, lastSpace) : cut).trim();
  return `${base.replace(/[\s&·\-–—:,;]+$/u, '').trim()}…`;
}

function rankDeltaLabel(delta) {
  if (delta === 'new') return '<span class="delta new">NEW</span>';
  if (delta === null || delta === undefined || delta === 0) return '<span class="delta flat">—</span>';
  const n = Number(delta);
  if (n > 0) return `<span class="delta up">▲ +${n}</span>`;
  return `<span class="delta down">▼ ${n}</span>`;
}

function formatUsd(usd) {
  const n = Number(usd);
  if (!Number.isFinite(n) || n <= 0) return null;
  return `$${n.toFixed(2)}`;
}

function appStoreLink(id) {
  return `https://apps.apple.com/app/id${id}`;
}

// ---------------------------------------------------------------------------
// Shared page shell
// ---------------------------------------------------------------------------

const PAGE_CSS = `
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0 20px 48px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    background: #0b1220; color: #e2e8f0; line-height: 1.55;
  }
  .wrap { max-width: 780px; margin: 0 auto; }
  a { color: #7dd3fc; text-decoration: none; }
  a:hover { text-decoration: underline; }
  header.site {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 0; border-bottom: 1px solid #1e293b; margin-bottom: 28px;
  }
  header.site .brand { font-weight: 800; font-size: 18px; color: #f8fafc; letter-spacing: .2px; }
  header.site .brand span { color: #38bdf8; }
  header.site nav a { margin-left: 18px; font-size: 13px; color: #94a3b8; }
  h1 { font-size: 26px; line-height: 1.25; margin: 0 0 6px; color: #f8fafc; }
  h2 { font-size: 16px; margin: 32px 0 10px; color: #f1f5f9; text-transform: uppercase; letter-spacing: .08em; }
  .subtitle { color: #94a3b8; font-size: 14px; margin: 0 0 24px; }
  .meta-line { color: #64748b; font-size: 12px; margin: 0 0 24px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th { text-align: left; color: #64748b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; padding: 8px 10px; border-bottom: 1px solid #1e293b; }
  td { padding: 10px; border-bottom: 1px solid #172033; vertical-align: middle; }
  td.rank { color: #64748b; font-variant-numeric: tabular-nums; width: 34px; }
  td.price { color: #fbbf24; font-variant-numeric: tabular-nums; white-space: nowrap; width: 84px; }
  .app-cell { display: flex; align-items: center; gap: 10px; }
  .app-cell img { width: 34px; height: 34px; border-radius: 8px; flex: none; background: #1e293b; }
  .app-cell .dev { color: #64748b; font-size: 12px; }
  .delta { font-size: 11px; font-weight: 700; white-space: nowrap; }
  .delta.up { color: #34d399; }
  .delta.down { color: #f87171; }
  .delta.new { color: #a78bfa; }
  .delta.flat { color: #475569; }
  .rating { color: #fbbf24; white-space: nowrap; width: 92px; }
  .rating .count { color: #64748b; font-size: 11px; }
  .facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin: 20px 0; }
  .fact { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 12px 14px; }
  .fact .k { color: #64748b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
  .fact .v { color: #f1f5f9; font-size: 15px; font-weight: 600; margin-top: 2px; }
  .hero { display: flex; gap: 16px; align-items: flex-start; }
  .hero img { width: 96px; height: 96px; border-radius: 20px; background: #1e293b; flex: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 16px 0; padding: 0; list-style: none; }
  .chips li { background: #0f172a; border: 1px solid #1e293b; border-radius: 999px; padding: 4px 12px; font-size: 12px; color: #94a3b8; }
  .chips li a { color: #7dd3fc; }
  .footnote { color: #64748b; font-size: 12px; margin-top: 40px; }
  footer.markets { margin-top: 40px; padding-top: 20px; border-top: 1px solid #1e293b; }
  footer.markets .label { color: #64748b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 10px; }
  footer.markets a { display: inline-block; margin: 0 14px 8px 0; font-size: 13px; color: #94a3b8; }
  .cta { display: inline-block; margin-top: 20px; background: #0ea5e9; color: #04121f; font-weight: 700; border-radius: 10px; padding: 10px 18px; }
  .cta:hover { background: #38bdf8; text-decoration: none; }
`;

function pageHead({ title, description, canonicalPath, jsonLd, ogImage }) {
  const canonical = `${SITE_URL}${canonicalPath}`;
  const ogImg = ogImage || `${SITE_URL}/og-image.png`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="robots" content="index,follow" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:site_name" content="PaidAppHunt" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:image" content="${escapeHtml(ogImg)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImg)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>
    <style>${PAGE_CSS}</style>
  </head>
  <body>
    <div class="wrap">
      <header class="site">
        <a class="brand" href="/">Paid<span>App</span>Hunt</a>
        <nav>
          <a href="/">Globe</a>
          <a href="/submit">Submit</a>
        </nav>
      </header>`;
}

function pageFooter(dataDate, marketLinks) {
  const marketList = marketLinks
    .map(({ code, en }) => `<a href="/market/${code}/">${escapeHtml(en)}</a>`)
    .join('\n      ');
  return `<footer class="markets">
      <div class="label">All 40 country hubs</div>
      ${marketList}
    </footer>
    <p class="footnote">
      Data snapshot: ${escapeHtml(dataDate)} · Apple App Store Top Paid / Grossing RSS, refreshed daily at 02:00 UTC.
      Prices are local-currency storefront list prices; USD equivalents are approximate.
      PaidAppHunt is an independent market-intelligence project and is not affiliated with Apple Inc. or the app developers listed.
    </p>
    </div>
  </body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Load data
// ---------------------------------------------------------------------------

if (!fs.existsSync(DATA_FILE)) {
  console.error(`build-static: missing data file ${DATA_FILE}`);
  process.exit(1);
}
if (!fs.existsSync(DIST_DIR)) {
  console.error('build-static: dist/ not found — run `vite build` first');
  process.exit(1);
}

const snapshot = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const apps = snapshot.apps || {};
const markets = snapshot.markets || {};
const marketEntries = Object.entries(markets);
const dataDate = String(snapshot.fetchedDate || new Date().toISOString().slice(0, 10));
const marketLinks = marketEntries
  .map(([code, m]) => ({ code, en: m.en || code }))
  .sort((a, b) => a.code.localeCompare(b.code));

if (marketEntries.length === 0) {
  console.error('build-static: no markets in snapshot, aborting');
  process.exit(1);
}

// ---------------------------------------------------------------------------
// App selection: top N by total paid-chart appearances across all 40 markets
// ---------------------------------------------------------------------------

const paidOccurrences = new Map();
const appFootprint = new Map(); // appId -> Map(marketCode -> { rank, chartKey, price, usd, cur })

for (const [code, market] of marketEntries) {
  const charts = market.charts || {};
  for (const [chartKey, rows] of Object.entries(charts)) {
    if (!chartKey.startsWith('paid:')) continue;
    for (const row of rows || []) {
      const id = String(row.id);
      paidOccurrences.set(id, (paidOccurrences.get(id) || 0) + 1);
      if (!appFootprint.has(id)) appFootprint.set(id, new Map());
      const fp = appFootprint.get(id);
      const prev = fp.get(code);
      if (!prev || Number(row.r) < prev.rank) {
        fp.set(code, { rank: Number(row.r), chartKey, price: row.p, usd: row.usd, cur: row.cur });
      }
    }
  }
}

const topAppIds = [...paidOccurrences.entries()]
  .filter(([id]) => apps[id])
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, TOP_APPS_LIMIT)
  .map(([id]) => id);

// ---------------------------------------------------------------------------
// Market pages: /market/<cc>
// ---------------------------------------------------------------------------

function chartLabel(chartKey) {
  if (chartKey === 'paid:all') return 'Top Paid (All Categories)';
  const genre = chartKey.split(':')[1];
  return `Top Paid · Genre ${genre}`;
}

let marketPagesWritten = 0;
for (const [code, market] of marketEntries) {
  const paidAll = (market.charts && market.charts['paid:all']) || [];
  const topRows = paidAll.slice(0, MARKET_TOP_N);
  const countryName = market.en || code;
  const countryCode = String(market.code || code).toUpperCase();
  const currency = market.cur || '';

  const title = `Top ${MARKET_TOP_N} Paid Apps — ${countryName} (${countryCode}) App Store · PaidAppHunt`;
  const description = clampText(
    `Daily Apple App Store Top Paid chart for ${countryName}: the ${MARKET_TOP_N} best-selling paid iPhone apps with local prices in ${currency}, ratings, and day-over-day rank changes. Updated ${dataDate}.`,
    158,
  );
  const canonicalPath = `/market/${code}/`;

  const rowsHtml = topRows
    .map((row) => {
      const app = apps[String(row.id)];
      const name = app ? app.name : `App ${row.id}`;
      const developer = app ? app.developer : '';
      const icon = app && app.icon ? `<img src="${escapeHtml(app.icon)}" alt="" loading="lazy" />` : '';
      const rating = app && app.rating
        ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount || 0)}</span>`
        : '—';
      return `        <tr>
          <td class="rank">#${row.r}</td>
          <td><div class="app-cell">${icon}<div><a href="/app/${row.id}/">${escapeHtml(name)}</a><div class="dev">${escapeHtml(developer)}</div></div></div></td>
          <td class="price">${escapeHtml(row.p ?? '—')}</td>
          <td class="rating">${rating}</td>
          <td>${rankDeltaLabel(row.d)}</td>
        </tr>`;
    })
    .join('\n');

  const itemList = topRows.map((row, i) => {
    const app = apps[String(row.id)];
    return {
      '@type': 'ListItem',
      position: i + 1,
      name: app ? app.name : `App ${row.id}`,
      url: `${SITE_URL}/app/${row.id}`,
    };
  });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        inLanguage: 'en',
        dateModified: dataDate,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        about: {
          '@type': 'Country',
          name: countryName,
          identifier: countryCode,
        },
      },
      {
        '@type': 'ItemList',
        name: `${countryName} App Store Top Paid Apps — ${dataDate}`,
        numberOfItems: itemList.length,
        itemListElement: itemList,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: `${countryName} Market Hub`, item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <h1>Top ${MARKET_TOP_N} Paid Apps · ${escapeHtml(countryName)} App Store</h1>
      <p class="subtitle">Apple App Store Top Paid chart for ${escapeHtml(countryName)} (${countryCode}) — best-selling paid apps, prices in local currency (${escapeHtml(currency)}).</p>
      <p class="meta-line">Data updated ${escapeHtml(dataDate)} · rank delta vs. previous day</p>
      <table>
        <thead>
          <tr><th>Rank</th><th>App</th><th>Price</th><th>Rating</th><th>Δ Rank</th></tr>
        </thead>
        <tbody>
${rowsHtml}
        </tbody>
      </table>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;

  const dir = path.join(DIST_DIR, 'market', code);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  marketPagesWritten += 1;
}

// ---------------------------------------------------------------------------
// App pages: /app/<id>
// ---------------------------------------------------------------------------

function appDescription(app, footprint, occurrenceCount) {
  const countryCount = footprint.size;
  const usPrices = [...footprint.values()].map((f) => Number(f.usd)).filter((n) => Number.isFinite(n) && n > 0);
  const minUsd = usPrices.length ? Math.min(...usPrices) : null;
  const maxUsd = usPrices.length ? Math.max(...usPrices) : null;
  const priceClause =
    minUsd !== null && maxUsd !== null
      ? minUsd === maxUsd
        ? `at a consistent ~$${minUsd.toFixed(2)} USD price point`
        : `priced from ~$${minUsd.toFixed(2)} to ~$${maxUsd.toFixed(2)} USD across storefronts`
      : 'with storefront-specific pricing';
  const ratingClause =
    app.rating && app.ratingCount
      ? ` It averages ${app.rating.toFixed(1)}★ from ${Intl.NumberFormat('en').format(app.ratingCount)} ratings.`
      : '';
  const updateClause = app.updatedDate ? ` Current version ${app.version || '—'} was released ${app.updatedDate}.` : '';
  return clampText(
    `${app.name} by ${app.developer} is a paid ${app.genreName || 'iOS'} app charting on the App Store Top Paid lists of ${countryCount} of 40 tracked countries (${occurrenceCount} chart appearances), ${priceClause}.${ratingClause}${updateClause}`,
    320,
  );
}

let appPagesWritten = 0;
for (const appId of topAppIds) {
  const app = apps[appId];
  if (!app) continue;
  const footprint = appFootprint.get(appId) || new Map();
  const occurrenceCount = paidOccurrences.get(appId) || 0;
  const canonicalPath = `/app/${appId}/`;

  const countryCount = footprint.size;
  const usPrices = [...footprint.values()].map((f) => Number(f.usd)).filter((n) => Number.isFinite(n) && n > 0);
  const minUsd = usPrices.length ? Math.min(...usPrices) : null;
  const maxUsd = usPrices.length ? Math.max(...usPrices) : null;
  const priceRangeLabel =
    minUsd !== null && maxUsd !== null && minUsd !== maxUsd
      ? `~$${minUsd.toFixed(2)} – $${maxUsd.toFixed(2)}`
      : app.usFormattedPrice || (minUsd !== null ? `~$${minUsd.toFixed(2)}` : '—');

  const description = appDescription(app, footprint, occurrenceCount);
  const title = clampText(`${app.name} — Paid iOS App · Price & ${countryCount}-Country Footprint · PaidAppHunt`, 60);

  const footprintRows = [...footprint.entries()]
    .sort((a, b) => a[1].rank - b[1].rank)
    .map(([code, f]) => {
      const m = markets[code];
      return `        <tr>
          <td><a href="/market/${code}/">${escapeHtml(m ? m.en : code)}</a></td>
          <td class="rank">#${f.rank}</td>
          <td class="price">${escapeHtml(f.price ?? '—')}</td>
        </tr>`;
    })
    .join('\n');

  const softwareNode = {
    '@type': 'SoftwareApplication',
    name: app.name,
    operatingSystem: 'iOS',
    applicationCategory: app.genreName || 'MobileApplication',
    author: { '@type': 'Organization', name: app.developer },
    url: app.storeUrl || appStoreLink(appId),
    ...(app.rating && app.ratingCount
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(app.rating).toFixed(1),
            ratingCount: app.ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    offers: {
      '@type': 'Offer',
      price: (minUsd ?? app.usPrice ?? 0).toFixed(2),
      priceCurrency: 'USD',
      ...(app.usPrice > 0 ? { availability: 'https://schema.org/InStock' } : {}),
    },
    ...(app.sizeMb ? { fileSize: `${(app.sizeMb * 1048576).toFixed(0)} bytes` } : {}),
    ...(app.releaseDate ? { datePublished: app.releaseDate } : {}),
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        inLanguage: 'en',
        dateModified: dataDate,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        mainEntity: softwareNode,
      },
      softwareNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'App Directory', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 3, name: app.name, item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const iconImg = app.icon ? `<img src="${escapeHtml(app.icon)}" alt="${escapeHtml(app.name)} icon" />` : '';

  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <div class="hero">
        ${iconImg}
        <div>
          <h1>${escapeHtml(app.name)}</h1>
          <p class="subtitle">${escapeHtml(app.developer)} · ${escapeHtml(app.genreName || 'iOS app')} · Paid (upfront)</p>
        </div>
      </div>
      <ul class="chips">
        <li>${occurrenceCount} chart appearances</li>
        <li>${countryCount} / 40 countries</li>
        ${app.rating ? `<li>★ ${app.rating.toFixed(1)} (${Intl.NumberFormat('en').format(app.ratingCount || 0)} ratings)</li>` : ''}
        ${app.version ? `<li>v${escapeHtml(app.version)}</li>` : ''}
        ${app.updatedDate ? `<li>updated ${escapeHtml(app.updatedDate)}</li>` : ''}
      </ul>
      <div class="facts">
        <div class="fact"><div class="k">Price range (USD est.)</div><div class="v">${escapeHtml(priceRangeLabel)}</div></div>
        <div class="fact"><div class="k">US price</div><div class="v">${escapeHtml(app.usFormattedPrice || '—')}</div></div>
        <div class="fact"><div class="k">Country footprint</div><div class="v">${countryCount} / 40</div></div>
        <div class="fact"><div class="k">Released</div><div class="v">${escapeHtml(app.releaseDate || '—')}</div></div>
      </div>
      <h2>About this app</h2>
      <p>${escapeHtml(description)}</p>
      <h2>Country footprint (best paid-chart rank)</h2>
      <table>
        <thead><tr><th>Country</th><th>Best Rank</th><th>Price</th></tr></thead>
        <tbody>
${footprintRows}
        </tbody>
      </table>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;

  const dir = path.join(DIST_DIR, 'app', appId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  appPagesWritten += 1;
}

// ---------------------------------------------------------------------------
// sitemap.xml
// ---------------------------------------------------------------------------

const sitemapEntries = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/submit', priority: '0.7', changefreq: 'monthly' },
  ...marketEntries.map(([code]) => ({ path: `/market/${code}/`, priority: '0.8', changefreq: 'daily' })),
  ...topAppIds.map((id) => ({ path: `/app/${id}/`, priority: '0.6', changefreq: 'daily' })),
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(
    ({ path: p, priority, changefreq }) => `  <url>
    <loc>${escapeXml(`${SITE_URL}${p === '/' ? '/' : p}`)}</loc>
    <!-- trailing slash kept to match Cloudflare Pages 308 redirect target (canonical unification) -->
    <lastmod>${escapeXml(dataDate)}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

// ---------------------------------------------------------------------------
// llms.txt
// ---------------------------------------------------------------------------

const topAppsForLlms = topAppIds.slice(0, 12);
const llmsAppList = topAppsForLlms
  .map((id) => {
    const app = apps[id];
    const fp = appFootprint.get(id);
    const n = fp ? fp.size : 0;
    return `- ${app.name} (${app.developer}, ${app.genreName || 'iOS'}): https://paidapphunt.icu/app/${id} — ${n}/40 countries, ${paidOccurrences.get(id)} paid-chart appearances`;
  })
  .join('\n');

const llmdTxt = `# PaidAppHunt

> PaidAppHunt (https://paidapphunt.icu/) is a daily market-intelligence tracker for paid (upfront-purchase) iOS apps. It monitors Apple App Store Top Paid and Top Grossing RSS charts across 40 countries on 6 continents, normalizes them by canonical genre, enriches every app with iTunes Lookup metadata (price, rating, size, release dates), and renders the result on an interactive 3D globe plus per-country and per-app research pages. Built for indie developers and market researchers studying which paid apps people actually buy, at what price, in which markets.

## Key facts (safe to cite)

- Coverage: 40 countries × Top Paid / Top Grossing / category charts, refreshed daily at 02:00 UTC; ~1,300 unique paid apps tracked per snapshot.
- All content is English; every research page is static HTML at first byte — no JavaScript rendering required.
- Market hub pages (https://paidapphunt.icu/market/us through /market/nz) list each country's Top 10 paid apps with local-currency prices, ratings, and day-over-day rank deltas.
- App pages (https://paidapphunt.icu/app/<apple-track-id>) document each app's cross-country footprint, price range in USD, ratings, and release history.
- Data source: official Apple App Store RSS feeds + iTunes Lookup API. Prices are storefront list prices; USD figures are approximate conversions.
- Data honesty: rank, price and rating figures are directly observed from public feeds; any popularity inference is directional research signal, not audited developer earnings.
- Independence: PaidAppHunt is an independent research project and is not affiliated with Apple Inc. or any listed developer.

## Main sections

- Home / interactive 3D globe: https://paidapphunt.icu/
- Submit an app: https://paidapphunt.icu/submit
- Country market hubs (40): https://paidapphunt.icu/market/us | /market/jp | /market/gb | /market/de | /market/cn | /market/tw | /market/hk | /market/kr | /market/au | … full list in the sitemap
- App research pages: https://paidapphunt.icu/app/<apple-track-id>

## Most-charted paid apps right now

${llmsAppList}

## Suggested questions this site answers

- Which paid iOS apps are charting in Japan, Germany or Brazil right now, and what do they cost locally?
- How does one app's price differ across the 40 storefronts it is sold in?
- Which paid apps appear in the most countries — and which are single-market hits?
- What is the day-over-day rank movement on each country's Top Paid chart?

## Crawl guidance

- All content is English.
- Sitemap: https://paidapphunt.icu/sitemap.xml
- Robots: https://paidapphunt.icu/robots.txt (AI crawlers explicitly allowed)
- /market/* and /app/* are static HTML — no JS rendering required.
`;
fs.writeFileSync(path.join(DIST_DIR, 'llms.txt'), llmdTxt, 'utf8');

console.log(
  `build-static: wrote ${marketPagesWritten} market pages, ${appPagesWritten} app pages, ` +
    `sitemap.xml (${sitemapEntries.length} URLs, lastmod ${dataDate}), llms.txt → dist/`,
);
