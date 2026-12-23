import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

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
// APPENDIX v2.1 — per-country Top 500 deeplink + category hub pages
// (purely additive: existing sections above are untouched)
// ---------------------------------------------------------------------------

const SPA_MARKET_DEEPLINK = (cc) => `/?market=${cc}&limit=500`;
const CATEGORY_HUB_TOP_N = 50;
const CATEGORY_GENRES_SSG = [
  { id: '6007', slug: 'productivity', name: 'Productivity' },
  { id: '6002', slug: 'utilities', name: 'Utilities' },
  { id: '6008', slug: 'photo-video', name: 'Photo & Video' },
  { id: '6013', slug: 'health-fitness', name: 'Health & Fitness' },
  { id: '6000', slug: 'business', name: 'Business' },
  { id: '6015', slug: 'finance', name: 'Finance' },
  { id: '6011', slug: 'music', name: 'Music' },
  { id: '6017', slug: 'education', name: 'Education' },
  { id: '6014', slug: 'games', name: 'Games' },
  { id: '6016', slug: 'entertainment', name: 'Entertainment' },
  { id: '6012', slug: 'lifestyle', name: 'Lifestyle' },
  { id: '6018', slug: 'books', name: 'Books' },
  { id: '6005', slug: 'social-networking', name: 'Social Networking' },
  { id: '6001', slug: 'weather', name: 'Weather' },
];

// ---------------------------------------------------------------------------
// Category hub pages: /category/<slug>/
// Cross-40-country rollup of one paid category chart, ranked by country count.
// ---------------------------------------------------------------------------

const categoryHubUrls = [];

function categoryDirectoryRows(genreId) {
  const perApp = new Map(); // id -> { countries: Set, bestRank, priceLabels, usd }
  for (const [code, market] of marketEntries) {
    const rows = (market.charts || {})[`paid:${genreId}`] || [];
    for (const row of rows || []) {
      const id = String(row.id);
      let rec = perApp.get(id);
      if (!rec) {
        rec = { countries: new Set(), bestRank: Infinity, priceLabels: [], usd: [] };
        perApp.set(id, rec);
      }
      rec.countries.add(code);
      if (Number(row.r) < rec.bestRank) rec.bestRank = Number(row.r);
      if (row.p && !rec.priceLabels.includes(row.p)) rec.priceLabels.push(row.p);
      if (Number(row.usd) > 0) rec.usd.push(Number(row.usd));
    }
  }
  return [...perApp.entries()]
    .map(([id, rec]) => ({
      id,
      countryCount: rec.countries.size,
      bestRank: rec.bestRank,
      minUsd: rec.usd.length ? Math.min(...rec.usd) : null,
      maxUsd: rec.usd.length ? Math.max(...rec.usd) : null,
    }))
    .sort((a, b) => b.countryCount - a.countryCount || a.bestRank - b.bestRank)
    .slice(0, CATEGORY_HUB_TOP_N);
}

let categoryPagesWritten = 0;
for (const genre of CATEGORY_GENRES_SSG) {
  const directoryRows = categoryDirectoryRows(genre.id);
  if (directoryRows.length === 0) continue;
  const canonicalPath = `/category/${genre.slug}/`;
  categoryHubUrls.push({ path: canonicalPath, priority: '0.7', changefreq: 'daily' });

  const title = `Top Paid ${genre.name} Apps Across 40 Countries · PaidAppHunt`;
  const description = clampText(
    `The most-charted paid ${genre.name} iOS apps on Apple App Store Top Paid category charts across 40 countries, ranked by country coverage. Updated ${dataDate}.`,
    158,
  );
  const leadApp = apps[directoryRows[0].id];
  const ogImage = leadApp && leadApp.icon ? leadApp.icon : undefined;

  const rowsHtml = directoryRows
    .map((rec, i) => {
      const app = apps[rec.id];
      const name = app ? app.name : `App ${rec.id}`;
      const developer = app ? app.developer : '';
      const icon = app && app.icon ? `<img src="${escapeHtml(app.icon)}" alt="" loading="lazy" />` : '';
      const rating = app && app.rating
        ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount || 0)}</span>`
        : '—';
      const usdRange =
        rec.minUsd !== null && rec.maxUsd !== null
          ? rec.minUsd === rec.maxUsd
            ? `~$${rec.minUsd.toFixed(2)}`
            : `~$${rec.minUsd.toFixed(2)}–${rec.maxUsd.toFixed(2)}`
          : '—';
      return `        <tr>
          <td class="rank">${i + 1}</td>
          <td><div class="app-cell">${icon}<div><a href="/app/${rec.id}/">${escapeHtml(name)}</a><div class="dev">${escapeHtml(developer)}</div></div></div></td>
          <td>${rec.countryCount} / 40</td>
          <td class="price">${usdRange}</td>
          <td class="rating">${rating}</td>
        </tr>`;
    })
    .join('\n');

  const itemList = directoryRows.slice(0, 25).map((rec, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: apps[rec.id] ? apps[rec.id].name : `App ${rec.id}`,
    url: `${SITE_URL}/app/${rec.id}/`,
  }));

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
        about: { '@type': 'Thing', name: `${genre.name} Paid iOS Apps` },
      },
      {
        '@type': 'ItemList',
        name: `Top Paid ${genre.name} Apps across 40 countries — ${dataDate}`,
        numberOfItems: itemList.length,
        itemListElement: itemList,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: `${genre.name} Category Hub`, item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const marketChipLinks = marketEntries
    .slice(0, 12)
    .map(([code, m]) => `<li><a href="/market/${code}/">${escapeHtml(m.en || code)}</a></li>`)
    .join('');

  const html = `${pageHead({ title, description, canonicalPath, jsonLd, ogImage })}
      <h1>Top Paid ${escapeHtml(genre.name)} Apps · ${directoryRows.length}-Country Rollup</h1>
      <p class="subtitle">Paid ${escapeHtml(genre.name)} apps ranked by how many of the 40 tracked App Store storefronts they chart on (Apple category <code>id${escapeHtml(genre.id)}</code>).</p>
      <p class="meta-line">Data updated ${escapeHtml(dataDate)} · best category rank breaks ties</p>
      <table>
        <thead>
          <tr><th>#</th><th>App</th><th>Countries</th><th>USD est.</th><th>Rating</th></tr>
        </thead>
        <tbody>
${rowsHtml}
        </tbody>
      </table>
      <ul class="chips">${marketChipLinks}</ul>
      <a class="cta" href="/">Browse all 14 category hubs on the interactive globe →</a>
${pageFooter(dataDate, marketLinks)}`;

  const dir = path.join(DIST_DIR, 'category', genre.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  categoryPagesWritten += 1;
}

// A small index page linking all category hubs, for crawlability
if (categoryHubUrls.length > 0) {
  const canonicalPath = '/category/';
  categoryHubUrls.push({ path: canonicalPath, priority: '0.5', changefreq: 'daily' });
  const links = CATEGORY_GENRES_SSG.filter((g) => categoryHubUrls.some((u) => u.path === `/category/${g.slug}/`))
    .map((g) => `<li><a href="/category/${g.slug}/">Top Paid ${escapeHtml(g.name)} Apps</a> — 40-country rollup</li>`)
    .join('\n      ');
  const title = 'App Store Paid Category Hubs · 14 Genres × 40 Countries · PaidAppHunt';
  const description = clampText(
    `Directory of PaidAppHunt's 14 paid-app category hubs: cross-country Top Paid rollups for Productivity, Utilities, Photo & Video, Games and more, each covering 40 App Store storefronts.`,
    158,
  );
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
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Category Hubs', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };
  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <h1>Paid App Category Hubs</h1>
      <p class="subtitle">14 App Store categories · per-genre Top Paid rollups across 40 countries</p>
      <p class="meta-line">Data updated ${escapeHtml(dataDate)}</p>
      <ul>
      ${links}
      </ul>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;
  fs.writeFileSync(path.join(DIST_DIR, 'category', 'index.html'), html, 'utf8');
  categoryPagesWritten += 1;
}

// ---------------------------------------------------------------------------
// Market pages Top-500 annotation (additive rewrite of dist output only)
// ---------------------------------------------------------------------------
let marketPagesAnnotated = 0;
for (const [code, market] of marketEntries) {
  const paidAll = (market.charts && market.charts['paid:all']) || [];
  const chartDepth = paidAll.length;
  if (chartDepth <= MARKET_TOP_N) continue;
  const marketHtmlPath = path.join(DIST_DIR, 'market', code, 'index.html');
  if (!fs.existsSync(marketHtmlPath)) continue;
  let html = fs.readFileSync(marketHtmlPath, 'utf8');

  const countryName = market.en || code;
  const countryCode = String(market.code || code).toUpperCase();
  const note = `      <p class="meta-line">Full chart depth: ${chartDepth} paid apps tracked for ${escapeHtml(countryName)} (${countryCode}) — snapshot ${escapeHtml(dataDate)}.</p>
      <a class="cta deep-link" href="/?market=${code}&limit=500">View the full ${chartDepth}-app chart in the interactive app →</a>
`;
  const anchor = 'Open the interactive 40-country globe →</a>';
  const anchorIdx = html.indexOf(anchor);
  if (anchorIdx === -1) continue;
  const insertPos = anchorIdx + anchor.length + 1;
  html = html.slice(0, insertPos) + note + html.slice(insertPos);
  fs.writeFileSync(marketHtmlPath, html, 'utf8');
  marketPagesAnnotated += 1;
}

// Extra JSON-LD for market pages: richer ItemList via deeplink URLs
// (handled above by annotation; deep links pass ?market=<cc>&limit=500 to SPA)

console.log(
  `build-static appendix: wrote ${categoryPagesWritten} category hub pages, annotated ${marketPagesAnnotated} market pages with deep links`,
);

// (sitemap.xml is assembled and deduplicated once at the end of the build,
// after markets, apps, categories, teardowns, and indexable tag hubs are written.)

// ---------------------------------------------------------------------------
// Teardown long-form articles: /teardown/<slug>/  (content/teardowns/*.md)
//
// Chinese 万字级 teardown hub for indie devs. Each article is a markdown file
// with YAML front matter (title / app_id / app_name / developer / genre /
// date / summary / word_count). Zero-dependency front-matter parser + minimal
// markdown→HTML renderer; article bodies may be replaced by the writing
// pipeline at any length — the renderer handles arbitrary lengths.
// ---------------------------------------------------------------------------

const TEARDOWN_CONTENT_DIR = path.resolve('content/teardowns');

const TEARDOWN_GENRE_LABELS = {
  '6000': '商务', '6001': '天气', '6002': '实用工具', '6003': '旅游', '6004': '体育',
  '6005': '社交', '6006': '参考', '6007': '效率工具', '6008': '摄影录像', '6009': '新闻',
  '6010': '导航', '6011': '音乐', '6012': '生活', '6013': '健康健美', '6014': '游戏',
  '6015': '财务', '6016': '娱乐', '6017': '教育', '6018': '图书', '6020': '医疗',
  '6023': '美食佳饮', '6024': '购物', '6026': '开发者工具', '6027': '图形与设计',
};

function teardownGenreLabel(genreId) {
  const key = String(genreId || '').trim();
  if (!key) return 'iOS';
  if (TEARDOWN_GENRE_LABELS[key]) return TEARDOWN_GENRE_LABELS[key];
  if (/^\d+$/.test(key)) return `分类 ${key}`;
  return key;
}

function parseMarkdownFrontMatter(raw) {
  const text = String(raw || '').replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const kv = /^([A-Za-z0-9_-]+)\s*:\s?(.*)$/.exec(line);
    if (!kv) continue;
    let value = kv[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    data[kv[1]] = value;
  }
  return { data, body: text.slice(match[0].length) };
}

function sanitizeMarkdownUrl(rawEscapedUrl) {
  const url = String(rawEscapedUrl || '').trim();
  if (/^(https?:\/\/|mailto:|\/(?!\/)|\.{1,2}\/|#)/i.test(url)) return url;
  return null;
}

function renderInlineMarkdown(text) {
  let s = escapeHtml(text);
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s（(【「『])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label, rawUrl) => {
    const safeUrl = sanitizeMarkdownUrl(rawUrl);
    if (!safeUrl) return label;
    const relAttr = /^https?:\/\//i.test(safeUrl) ? ' rel="noopener noreferrer"' : '';
    return `<a href="${safeUrl}"${relAttr}>${label}</a>`;
  });
  return s;
}

function parseMarkdownTableRow(line) {
  const t = line.trim();
  if (!t.startsWith('|')) return null;
  let inner = t.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  return inner.split('|').map((c) => c.trim());
}

function renderMarkdownBody(body) {
  const lines = String(body || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (trimmed.startsWith('```')) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (trimmed === '') {
      i += 1;
      continue;
    }

    if (/^([-*_])(\s*\1){2,}$/.test(trimmed)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    const h = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (h) {
      const level = h[1].length <= 1 ? 2 : Math.min(h[1].length, 6);
      out.push(`<h${level}>${renderInlineMarkdown(h[2])}</h${level}>`);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote>${renderMarkdownBody(quote.join('\n'))}</blockquote>`);
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?\s*:?-{2,}:?\s*\|/.test(lines[i + 1].trim())
    ) {
      const header = parseMarkdownTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseMarkdownTableRow(lines[i]));
        i += 1;
      }
      out.push(`<table>
        <thead><tr>${header.map((c) => `<th>${renderInlineMarkdown(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`).join('\n')}</tbody>
      </table>`);
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      out.push(`<ul>\n${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('\n')}\n</ul>`);
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      out.push(`<ol>\n${items.map((it) => `<li>${renderInlineMarkdown(it)}</li>`).join('\n')}\n</ol>`);
      continue;
    }

    const para = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        next === '' ||
        next.startsWith('```') ||
        next.startsWith('#') ||
        next.startsWith('>') ||
        next.startsWith('|') ||
        /^[-*+]\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next) ||
        /^([-*_])(\s*\1){2,}$/.test(next)
      ) break;
      para.push(next);
      i += 1;
    }
    out.push(`<p>${renderInlineMarkdown(para.join('\n'))}</p>`);
  }
  return out.join('\n');
}

const teardownFiles = fs.existsSync(TEARDOWN_CONTENT_DIR)
  ? fs.readdirSync(TEARDOWN_CONTENT_DIR).filter((f) => f.toLowerCase().endsWith('.md')).sort()
  : [];

const teardownDocs = teardownFiles
  .map((file) => {
    const slug = file.replace(/\.md$/i, '');
    const { data, body } = parseMarkdownFrontMatter(
      fs.readFileSync(path.join(TEARDOWN_CONTENT_DIR, file), 'utf8'),
    );
    const appId = String(data.app_id || '').replace(/\D/g, '');
    const linkedApp = appId ? apps[appId] : undefined;
    const genreId = String(data.genre || (linkedApp ? linkedApp.genreId : '') || '').trim();
    return {
      slug,
      title: data.title || slug,
      appId,
      appName: data.app_name || (linkedApp ? linkedApp.name : '') || '付费 App',
      developer: data.developer || (linkedApp ? linkedApp.developer : '') || '',
      genreId,
      genreLabel: teardownGenreLabel(genreId),
      date: data.date || dataDate,
      summary: data.summary || '',
      wordCount: Number(data.word_count) || String(body || '').replace(/\s+/g, '').length,
      icon: linkedApp && linkedApp.icon ? linkedApp.icon : '',
      bodyHtml: renderMarkdownBody(body),
    };
  })
  .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

// Emit in-SPA teardown JSON payloads (pre-rendered safe HTML — 0 KB runtime markdown parser)
const TEARDOWN_DATA_DIR = path.join(DIST_DIR, 'data', 'teardowns');
fs.mkdirSync(TEARDOWN_DATA_DIR, { recursive: true });
const teardownsIndex = teardownDocs.map((doc) => ({
  slug: doc.slug,
  title: doc.title,
  appId: doc.appId,
  appName: doc.appName,
  developer: doc.developer,
  genreId: doc.genreId,
  genreLabel: doc.genreLabel,
  date: doc.date,
  summary: doc.summary,
  wordCount: doc.wordCount,
}));
fs.writeFileSync(
  path.join(DIST_DIR, 'data', 'teardowns-index.json'),
  JSON.stringify(teardownsIndex),
  'utf8',
);
for (const doc of teardownDocs) {
  fs.writeFileSync(
    path.join(TEARDOWN_DATA_DIR, `${doc.slug}.json`),
    JSON.stringify({
      slug: doc.slug,
      title: doc.title,
      appId: doc.appId,
      appName: doc.appName,
      developer: doc.developer,
      genreId: doc.genreId,
      genreLabel: doc.genreLabel,
      date: doc.date,
      summary: doc.summary,
      wordCount: doc.wordCount,
      html: doc.bodyHtml,
    }),
    'utf8',
  );
}

const TEARDOWN_ARTICLE_CSS = `
  article.teardown { max-width: 760px; }
  article.teardown h1 { font-size: 29px; line-height: 1.4; }
  article.teardown .prose { font-size: 17px; line-height: 1.75; color: #cbd5e1; margin-top: 28px; }
  article.teardown .prose p { margin: 1.2em 0; }
  article.teardown .prose h2 { text-transform: none; letter-spacing: 0; font-size: 23px; line-height: 1.45; margin: 52px 0 14px; color: #f1f5f9; }
  article.teardown .prose h3 { text-transform: none; letter-spacing: 0; font-size: 19px; margin: 36px 0 10px; color: #f1f5f9; }
  article.teardown .prose h4, article.teardown .prose h5, article.teardown .prose h6 { text-transform: none; letter-spacing: 0; font-size: 17px; margin: 28px 0 8px; color: #f1f5f9; }
  article.teardown .prose ul, article.teardown .prose ol { margin: 1.2em 0; padding-left: 1.7em; }
  article.teardown .prose li { margin: .5em 0; }
  article.teardown .prose strong { color: #f1f5f9; }
  article.teardown .prose blockquote { margin: 1.5em 0; padding: 12px 18px; border-left: 3px solid #38bdf8; background: #0f172a; border-radius: 0 10px 10px 0; color: #94a3b8; }
  article.teardown .prose blockquote p { margin: .35em 0; }
  article.teardown .prose code { background: #0f172a; border: 1px solid #1e293b; border-radius: 6px; padding: 1px 6px; font-size: .9em; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  article.teardown .prose pre { background: #0f172a; border: 1px solid #1e293b; border-radius: 10px; padding: 14px 16px; overflow-x: auto; line-height: 1.6; margin: 1.5em 0; }
  article.teardown .prose pre code { background: none; border: none; padding: 0; font-size: .92em; }
  article.teardown .prose table { margin: 1.6em 0; }
  article.teardown .prose hr { border: 0; border-top: 1px solid #1e293b; margin: 40px 0; }
  article.teardown ul.rel { list-style: none; padding: 0; margin: 10px 0 0; }
  article.teardown ul.rel li { padding: 11px 0; border-bottom: 1px solid #172033; }
  article.teardown ul.rel li:last-child { border-bottom: none; }
  article.teardown ul.rel a { font-weight: 600; font-size: 15px; }
  article.teardown ul.rel .rel-meta { display: block; color: #64748b; font-size: 12px; margin-top: 3px; }
`;

let teardownPagesWritten = 0;
for (const doc of teardownDocs) {
  const canonicalPath = `/teardown/${doc.slug}/`;
  const wordCountLabel = `${Intl.NumberFormat('en').format(doc.wordCount)} 字`;

  const related = teardownDocs.filter((d) => d.slug !== doc.slug).slice(0, 6);
  const relatedHtml = related.length
    ? `      <h2>相关阅读</h2>
      <ul class="rel">
      ${related
        .map(
          (d) =>
            `<li><a href="/teardown/${d.slug}/">${escapeHtml(d.title)}</a><span class="rel-meta">${escapeHtml(d.appName)} · ${escapeHtml(d.date)} · 约 ${Intl.NumberFormat('en').format(d.wordCount)} 字</span></li>`,
        )
        .join('\n      ')}
      </ul>`
    : '';

  const iconImg = doc.icon ? `<img src="${escapeHtml(doc.icon)}" alt="${escapeHtml(doc.appName)} icon" />` : '';
  const globeCta = doc.appId
    ? `      <a class="cta" href="/app/${doc.appId}/">在 40 国 3D 地球上查看 ${escapeHtml(doc.appName)} 的国家足迹 →</a>`
    : '';

  const title = clampText(`${doc.title} · 付费 App 深度拆解 · PaidAppHunt`, 68);
  const description = clampText(
    doc.summary || `深度拆解付费 App「${doc.appName}」：定价策略、40 国市场足迹、产品护城河与独立开发者可复制的经验。`,
    158,
  );

  const articleNode = {
    '@type': 'Article',
    headline: doc.title,
    description: doc.summary || description,
    inLanguage: 'zh-CN',
    datePublished: doc.date,
    dateModified: doc.date,
    wordCount: doc.wordCount,
    author: { '@type': 'Organization', name: 'PaidAppHunt Research', url: `${SITE_URL}/` },
    publisher: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
    mainEntityOfPage: `${SITE_URL}${canonicalPath}`,
    image: doc.icon || `${SITE_URL}/og-image.png`,
    about: {
      '@type': 'SoftwareApplication',
      name: doc.appName,
      operatingSystem: 'iOS',
      applicationCategory: doc.genreLabel,
      ...(doc.developer ? { author: { '@type': 'Organization', name: doc.developer } } : {}),
      ...(doc.appId ? { url: appStoreLink(doc.appId) } : {}),
    },
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        inLanguage: 'zh-CN',
        dateModified: doc.date,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        mainEntity: articleNode,
      },
      articleNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '付费 App 深度拆解', item: `${SITE_URL}/teardown/` },
          { '@type': 'ListItem', position: 3, name: doc.title, item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const html = `${pageHead({ title, description, canonicalPath, jsonLd, ogImage: doc.icon || undefined })}
    <style>${TEARDOWN_ARTICLE_CSS}</style>
    <article class="teardown">
      <div class="hero">
        ${iconImg}
        <div>
          <h1>${escapeHtml(doc.title)}</h1>
          <p class="subtitle">${escapeHtml(doc.developer)} · ${escapeHtml(doc.genreLabel)} · ${escapeHtml(doc.date)} 发布 · 约 ${wordCountLabel}</p>
        </div>
      </div>
      <ul class="chips">
        <li><a href="/teardown/">付费 App 深度拆解</a></li>
        ${doc.appId ? `<li><a href="/app/${doc.appId}/">${escapeHtml(doc.appName)} 数据档案</a></li>` : ''}
        ${doc.appId ? `<li><a href="${escapeHtml(appStoreLink(doc.appId))}" rel="noopener nofollow">App Store 页面</a></li>` : ''}
      </ul>
      <div class="prose">
${doc.bodyHtml}
      </div>
${globeCta}
${relatedHtml}
    </article>
${pageFooter(dataDate, marketLinks)}`;

  const dir = path.join(DIST_DIR, 'teardown', doc.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  teardownPagesWritten += 1;
}

// Teardown hub: /teardown/
if (teardownDocs.length > 0) {
  const canonicalPath = '/teardown/';
  const title = '付费 App 深度拆解 — 万字级付费 App 研究长文 · PaidAppHunt';
  const description = clampText(
    '付费 App 深度拆解：面向独立开发者与个人站长的中文万字长文研究，逐个拆解全球付费榜 App 的定价策略、40 国市场足迹、产品护城河与可复制的增长经验。',
    158,
  );

  const itemList = teardownDocs.map((doc, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: doc.title,
    url: `${SITE_URL}/teardown/${doc.slug}/`,
  }));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        inLanguage: 'zh-CN',
        dateModified: dataDate,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
      },
      {
        '@type': 'ItemList',
        name: '付费 App 深度拆解文章列表',
        numberOfItems: itemList.length,
        itemListElement: itemList,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '付费 App 深度拆解', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const cards = teardownDocs
    .map(
      (doc) => `      <article class="tcard">
        <h3><a href="/teardown/${doc.slug}/">${escapeHtml(doc.title)}</a></h3>
        <p class="tsum">${escapeHtml(doc.summary)}</p>
        <p class="tmeta">${escapeHtml(doc.date)}<span class="sep">·</span>约 ${Intl.NumberFormat('en').format(doc.wordCount)} 字<span class="sep">·</span>${escapeHtml(doc.genreLabel)}<span class="sep">·</span>${escapeHtml(doc.appName)}（${escapeHtml(doc.developer)}）</p>
      </article>`,
    )
    .join('\n');

  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
    <style>
  .tcard { background: #0f172a; border: 1px solid #1e293b; border-radius: 12px; padding: 18px 20px; margin: 14px 0; }
  .tcard h3 { margin: 0 0 8px; font-size: 18px; line-height: 1.5; color: #f1f5f9; }
  .tcard .tsum { color: #94a3b8; font-size: 14px; line-height: 1.7; margin: 0 0 10px; }
  .tcard .tmeta { color: #64748b; font-size: 12px; margin: 0; }
  .tcard .tmeta .sep { margin: 0 6px; color: #334155; }
    </style>
      <h1>付费 App 深度拆解</h1>
      <p class="subtitle">面向独立开发者与个人站长的万字级付费 App 研究长文 — 定价策略 · 40 国市场足迹 · 产品护城河 · 可复制经验。</p>
      <p class="meta-line">共 ${teardownDocs.length} 篇 · 数据底座：40 国 App Store Top Paid 每日快照</p>
${cards}
      <a class="cta" href="/">打开 40 国 3D 付费榜地球 →</a>
${pageFooter(dataDate, marketLinks)}`;

  fs.mkdirSync(path.join(DIST_DIR, 'teardown'), { recursive: true });
  fs.writeFileSync(path.join(DIST_DIR, 'teardown', 'index.html'), html, 'utf8');
}

// ---------------------------------------------------------------------------
// Selective high-value tag hub pages: /tag/<tag>/  (public/data/tags.json)
//
// Only curated tags with `indexable === true` and >= 15 real apps are emitted,
// capped at 60 pages to prevent scaled thin-page bloat.
// ---------------------------------------------------------------------------

const TAGS_FILE = path.resolve('public/data/tags.json');
const TAG_HUB_LIMIT = 60;
const TAG_MIN_APPS = 15;
const TAG_HUB_TOP_N = 50;
const topAppSet = new Set(topAppIds);
const tagHubUrls = [];
let tagPagesWritten = 0;

function formatTagLabel(slug) {
  return String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeTagEntries(raw) {
  if (!raw || typeof raw !== 'object') return [];
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (Array.isArray(raw.tags)) {
    list = raw.tags;
  } else if (Array.isArray(raw.items)) {
    list = raw.items;
  } else if (raw.tags && typeof raw.tags === 'object') {
    list = Object.entries(raw.tags).map(([k, v]) => ({ slug: k, ...(v && typeof v === 'object' ? v : {}) }));
  } else {
    list = Object.entries(raw)
      .filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v))
      .map(([k, v]) => ({ slug: k, ...v }));
  }

  // Optional reverse lookup map if tag entries omit explicit appIds
  const reverseMap = raw.appTags || raw.byApp;
  const reverseByTag = new Map();
  if (reverseMap && typeof reverseMap === 'object' && !Array.isArray(reverseMap)) {
    for (const [appId, tagList] of Object.entries(reverseMap)) {
      if (!Array.isArray(tagList)) continue;
      for (const t of tagList) {
        const key = String(t || '').trim().toLowerCase();
        if (!key) continue;
        if (!reverseByTag.has(key)) reverseByTag.set(key, []);
        reverseByTag.get(key).push(String(appId));
      }
    }
  }

  const seenSlugs = new Set();
  const normalized = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || entry.indexable !== true) continue;
    const slug = String(entry.slug ?? entry.tag ?? entry.id ?? '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const rawAppIds = Array.isArray(entry.appIds)
      ? entry.appIds
      : Array.isArray(entry.apps)
        ? entry.apps.map((item) => (item && typeof item === 'object' ? item.id : item))
        : reverseByTag.get(slug) || [];

    const appIds = [...new Set(rawAppIds.map((id) => String(id).trim()).filter((id) => id && apps[id]))];
    if (appIds.length < TAG_MIN_APPS) continue;

    normalized.push({
      slug,
      label: String(entry.label || entry.name || formatTagLabel(slug)).trim(),
      description: String(entry.description || entry.summary || '').trim(),
      appIds,
    });
  }

  return normalized
    .sort((a, b) => b.appIds.length - a.appIds.length || a.slug.localeCompare(b.slug))
    .slice(0, TAG_HUB_LIMIT);
}

if (!fs.existsSync(TAGS_FILE)) {
  console.log('build-static: public/data/tags.json not found — skipping /tag/ hub pages');
} else {
  let tagsRaw = null;
  try {
    tagsRaw = JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8'));
  } catch (err) {
    console.warn(`build-static: failed to parse ${TAGS_FILE} (${err.message}) — skipping /tag/ hub pages`);
  }

  const eligibleTags = tagsRaw ? normalizeTagEntries(tagsRaw) : [];
  for (const tag of eligibleTags) {
    const rankedApps = tag.appIds
      .map((id) => {
        const fp = appFootprint.get(id);
        let bestRank = Infinity;
        let minUsd = null;
        let maxUsd = null;
        if (fp) {
          for (const rec of fp.values()) {
            if (rec.rank < bestRank) bestRank = rec.rank;
            const usd = Number(rec.usd);
            if (Number.isFinite(usd) && usd > 0) {
              minUsd = minUsd === null ? usd : Math.min(minUsd, usd);
              maxUsd = maxUsd === null ? usd : Math.max(maxUsd, usd);
            }
          }
        }
        return {
          id,
          countryCount: fp ? fp.size : 0,
          bestRank,
          appearances: paidOccurrences.get(id) || 0,
          minUsd,
          maxUsd,
        };
      })
      .sort(
        (a, b) =>
          b.countryCount - a.countryCount ||
          a.bestRank - b.bestRank ||
          b.appearances - a.appearances ||
          a.id.localeCompare(b.id),
      )
      .slice(0, TAG_HUB_TOP_N);

    const canonicalPath = `/tag/${tag.slug}/`;
    const title = clampText(`Best Paid ${tag.label} iOS Apps (${tag.appIds.length} Tracked) · PaidAppHunt`, 65);
    const description = clampText(
      tag.description ||
        `${tag.appIds.length} paid iOS ${tag.label.toLowerCase()} apps tracked across 40 App Store Top Paid storefronts, ranked by country footprint. Updated ${dataDate}.`,
      158,
    );
    const leadApp = apps[rankedApps[0].id];
    const ogImage = leadApp && leadApp.icon ? leadApp.icon : undefined;

    const rowsHtml = rankedApps
      .map((rec, i) => {
        const app = apps[rec.id];
        const name = app ? app.name : `App ${rec.id}`;
        const developer = app ? app.developer : '';
        const icon = app && app.icon ? `<img src="${escapeHtml(app.icon)}" alt="" loading="lazy" />` : '';
        const appHref = topAppSet.has(rec.id) ? `/app/${rec.id}/` : app?.storeUrl || appStoreLink(rec.id);
        const relAttr = topAppSet.has(rec.id) ? '' : ' rel="noopener nofollow"';
        const rating =
          app && app.rating
            ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount || 0)}</span>`
            : '—';
        const usdLabel =
          rec.minUsd !== null && rec.maxUsd !== null
            ? rec.minUsd === rec.maxUsd
              ? `~$${rec.minUsd.toFixed(2)}`
              : `~$${rec.minUsd.toFixed(2)}–${rec.maxUsd.toFixed(2)}`
            : app?.usFormattedPrice || '—';
        return `        <tr>
          <td class="rank">${i + 1}</td>
          <td><div class="app-cell">${icon}<div><a href="${escapeHtml(appHref)}"${relAttr}>${escapeHtml(name)}</a><div class="dev">${escapeHtml(developer)}</div></div></div></td>
          <td>${rec.countryCount} / 40</td>
          <td class="price">${escapeHtml(usdLabel)}</td>
          <td class="rating">${rating}</td>
        </tr>`;
      })
      .join('\n');

    const itemList = rankedApps.map((rec, i) => {
      const app = apps[rec.id];
      const itemUrl = topAppSet.has(rec.id) ? `${SITE_URL}/app/${rec.id}/` : app?.storeUrl || appStoreLink(rec.id);
      return {
        '@type': 'ListItem',
        position: i + 1,
        name: app ? app.name : `App ${rec.id}`,
        url: itemUrl,
      };
    });

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: title,
          url: `${SITE_URL}${canonicalPath}`,
          description,
          inLanguage: 'en',
          dateModified: dataDate,
          isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
          about: { '@type': 'Thing', name: `${tag.label} Paid iOS Apps` },
        },
        {
          '@type': 'ItemList',
          name: `Best Paid ${tag.label} iOS Apps — ${dataDate}`,
          numberOfItems: itemList.length,
          itemListElement: itemList,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Tags', item: `${SITE_URL}/tag/` },
            { '@type': 'ListItem', position: 3, name: tag.label, item: `${SITE_URL}${canonicalPath}` },
          ],
        },
      ],
    };

    const html = `${pageHead({ title, description, canonicalPath, jsonLd, ogImage })}
      <h1>Paid ${escapeHtml(tag.label)} iOS Apps</h1>
      <p class="subtitle">Top ${rankedApps.length} of ${tag.appIds.length} tracked paid iOS apps tagged <code>${escapeHtml(tag.slug)}</code>, ranked by 40-country App Store Top Paid footprint.</p>
      <p class="meta-line">Data updated ${escapeHtml(dataDate)} · <a href="/tag/">All curated tags</a> · <a href="/search">Search all apps</a></p>
      <table>
        <thead>
          <tr><th>#</th><th>App</th><th>Countries</th><th>USD est.</th><th>Rating</th></tr>
        </thead>
        <tbody>
${rowsHtml}
        </tbody>
      </table>
      <p><a href="/search">Search &amp; filter the full catalog →</a></p>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;

    const dir = path.join(DIST_DIR, 'tag', tag.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    tagHubUrls.push({ path: canonicalPath, priority: '0.6', changefreq: 'weekly', lastmod: dataDate });
    tagPagesWritten += 1;
  }

  if (eligibleTags.length > 0) {
    const canonicalPath = '/tag/';
    const title = `Curated Paid iOS App Tags (${eligibleTags.length} Hubs) · PaidAppHunt`;
    const description = clampText(
      `Browse ${eligibleTags.length} curated, high-signal paid iOS app topic hubs built from 40-country App Store Top Paid chart snapshots. Updated ${dataDate}.`,
      158,
    );
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: title,
          url: `${SITE_URL}${canonicalPath}`,
          description,
          inLanguage: 'en',
          dateModified: dataDate,
          isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        },
        {
          '@type': 'ItemList',
          name: 'Curated Paid iOS App Tag Hubs',
          numberOfItems: eligibleTags.length,
          itemListElement: eligibleTags.map((tag, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: `${tag.label} (${tag.appIds.length} apps)`,
            url: `${SITE_URL}/tag/${tag.slug}/`,
          })),
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Tags', item: `${SITE_URL}${canonicalPath}` },
          ],
        },
      ],
    };
    const linksHtml = eligibleTags
      .map(
        (tag) =>
          `<li><a href="/tag/${tag.slug}/">${escapeHtml(tag.label)}</a> — ${tag.appIds.length} tracked paid apps</li>`,
      )
      .join('\n      ');
    const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <h1>Curated Paid App Tags</h1>
      <p class="subtitle">${eligibleTags.length} indexable topic hubs (minimum ${TAG_MIN_APPS} tracked paid apps per tag, capped at ${TAG_HUB_LIMIT}).</p>
      <p class="meta-line">Data updated ${escapeHtml(dataDate)} · <a href="/search">Search all apps</a></p>
      <ul>
      ${linksHtml}
      </ul>
      <p><a href="/search">Search &amp; filter the full catalog →</a></p>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;
    fs.mkdirSync(path.join(DIST_DIR, 'tag'), { recursive: true });
    fs.writeFileSync(path.join(DIST_DIR, 'tag', 'index.html'), html, 'utf8');
    tagHubUrls.push({ path: canonicalPath, priority: '0.5', changefreq: 'weekly', lastmod: dataDate });
    tagPagesWritten += 1;
  }

  console.log(`build-static: wrote ${tagPagesWritten} tag hub pages (${eligibleTags.length} indexable tags) → dist/tag/`);
}

// ---------------------------------------------------------------------------
// Performance payload: dist/data/global-core.json (additive slim snapshot)
// Leaves public/data/global-charts.json & dist/data/global-charts.json untouched.
// ---------------------------------------------------------------------------

const CORE_PAID_ALL_LIMIT = 50;
const CORE_OTHER_CHART_LIMIT = 25;
const coreUsedAppIds = new Set();
const coreMarkets = {};
for (const [code, market] of marketEntries) {
  const coreCharts = {};
  for (const [chartKey, rows] of Object.entries(market.charts || {})) {
    const limit = chartKey === 'paid:all' ? CORE_PAID_ALL_LIMIT : CORE_OTHER_CHART_LIMIT;
    const sliced = (rows || []).slice(0, limit);
    coreCharts[chartKey] = sliced;
    for (const row of sliced) coreUsedAppIds.add(String(row.id));
  }
  coreMarkets[code] = { ...market, charts: coreCharts };
}
const coreApps = {};
for (const id of coreUsedAppIds) {
  if (apps[id]) coreApps[id] = apps[id];
}
const corePayload = JSON.stringify({
  ...snapshot,
  isCore: true,
  coreLimits: { paidAll: CORE_PAID_ALL_LIMIT, otherCharts: CORE_OTHER_CHART_LIMIT },
  markets: coreMarkets,
  apps: coreApps,
});
const DATA_DIST_DIR = path.join(DIST_DIR, 'data');
fs.mkdirSync(DATA_DIST_DIR, { recursive: true });
const CORE_OUT_FILE = path.join(DATA_DIST_DIR, 'global-core.json');
fs.writeFileSync(CORE_OUT_FILE, corePayload, 'utf8');

const distFullFile = path.join(DATA_DIST_DIR, 'global-charts.json');
const fullBuf = fs.readFileSync(fs.existsSync(distFullFile) ? distFullFile : DATA_FILE);
const fullGzBytes = zlib.gzipSync(fullBuf).length;
const coreGzBytes = zlib.gzipSync(Buffer.from(corePayload, 'utf8')).length;
console.log(
  `build-static: data payload global-charts.json=${(fullBuf.length / 1048576).toFixed(2)} MiB (${(fullGzBytes / 1048576).toFixed(2)} MiB gz) | ` +
    `global-core.json=${(corePayload.length / 1048576).toFixed(2)} MiB (${(coreGzBytes / 1024).toFixed(0)} KiB gz, ${Object.keys(coreApps).length} apps)`,
);

// ---------------------------------------------------------------------------
// Unified, deduplicated sitemap.xml
// ---------------------------------------------------------------------------

const teardownSitemapUrls =
  teardownDocs.length > 0
    ? [
        { path: '/teardown/', priority: '0.6', changefreq: 'weekly', lastmod: dataDate },
        ...teardownDocs.map((doc) => ({
          path: `/teardown/${doc.slug}/`,
          priority: '0.6',
          changefreq: 'weekly',
          lastmod: doc.date,
        })),
      ]
    : [];

const rawSitemapEntries = [
  { path: '/', priority: '1.0', changefreq: 'daily', lastmod: dataDate },
  { path: '/submit', priority: '0.7', changefreq: 'monthly', lastmod: dataDate },
  ...marketEntries.map(([code]) => ({ path: `/market/${code}/`, priority: '0.8', changefreq: 'daily', lastmod: dataDate })),
  ...topAppIds.map((id) => ({ path: `/app/${id}/`, priority: '0.6', changefreq: 'daily', lastmod: dataDate })),
  ...categoryHubUrls.map((entry) => ({ ...entry, lastmod: dataDate })),
  ...teardownSitemapUrls,
  ...tagHubUrls,
];

const sitemapMap = new Map();
for (const entry of rawSitemapEntries) {
  if (!sitemapMap.has(entry.path)) sitemapMap.set(entry.path, entry);
}
const sitemapEntries = [...sitemapMap.values()];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(
    ({ path: p, priority, changefreq, lastmod }) => `  <url>
    <loc>${escapeXml(`${SITE_URL}${p === '/' ? '/' : p}`)}</loc>
    <lastmod>${escapeXml(lastmod || dataDate)}</lastmod>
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

// --- teardown section (appended): llms.txt board listing + build log ---
if (teardownDocs.length > 0) {
  const llmsTeardownSection = `

## 深度拆解板块（Teardowns — 中文长文板块）

- 「付费 App 深度拆解」是面向独立开发者与个人站长的中文长文研究板块，每篇 ≥10,000 字，逐个拆解付费 App 的定价策略、跨市场足迹、产品护城河与可复制经验；数据交叉引用本站 40 国付费榜快照与 App 档案页。
- 板块首页（CollectionPage + ItemList JSON-LD，纯静态 HTML）：https://paidapphunt.icu/teardown/
- 文章页（Article JSON-LD，含 wordCount / datePublished / 所拆解 App 的 SoftwareApplication）：https://paidapphunt.icu/teardown/<slug>/
${teardownDocs
  .map(
    (doc) =>
      `- ${doc.title}（拆解对象：${doc.appName} · ${doc.developer} · ${doc.genreLabel}）：https://paidapphunt.icu/teardown/${doc.slug}/ — 约 ${doc.wordCount} 字，${doc.date} 发布`,
  )
  .join('\n')}
- 注意：该板块正文为简体中文；站点其余研究页面为英文。
`;
  fs.appendFileSync(path.join(DIST_DIR, 'llms.txt'), llmsTeardownSection, 'utf8');
}

console.log(
  `build-static: wrote ${teardownPagesWritten} teardown articles + hub (${teardownDocs.length} docs) + JSON payloads → dist/teardown/ & dist/data/teardowns/`,
);

console.log(
  `build-static: wrote ${marketPagesWritten} market pages, ${appPagesWritten} app pages, ${categoryPagesWritten} category pages, ${tagPagesWritten} tag pages, ` +
    `sitemap.xml (${sitemapEntries.length} unique URLs, lastmod ${dataDate}), llms.txt → dist/`,
);
