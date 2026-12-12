/**
 * Server-rendered static article builders for crawler- and AI-readable content.
 *
 * The React SPA renders inside <div id="root">; these articles are injected
 * after it as plain, always-visible semantic HTML so Googlebot, AI crawlers and
 * no-JS visitors read the full page body without JS rendering. All copy is
 * generated deterministically from the same catalog the UI uses.
 */

import { FULL_CATALOG } from '../data/catalogLoader';
import { SEED_CASE_STUDIES } from '../data/seedCaseStudies';
import {
  ALLOWED_COUNTRIES,
  COUNTRY_META,
  slugifyAppName,
  splitTeardownMarkdown,
} from './radar';
import { escapeHtmlAttr } from './seo';
import { markdownToHtml } from './markdownToHtml';
import type {
  AppRecord,
  CountryCode,
  DailyRanking,
  IndieCaseStudy,
  TeardownRecord,
} from '../types/radar';

const MODELED_DATA_DISCLAIMER =
  'Revenue figures, download volumes and run-rate labels on PaidAppHunt are model estimates derived from public chart positions, storefront pricing and rating depth. They are directional market-research signals, not audited developer earnings.';

const ARTICLE_STYLE = `<style id="pah-seo-style">
.pah-seo{max-width:860px;margin:0 auto;padding:40px 20px 72px;font-family:Public Sans,system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.7;color:#1e293b;background:#f8fafc}
.pah-seo a{color:#1d4ed8}
.pah-seo h1{font-size:1.6rem;line-height:1.3;margin:0 0 8px;color:#0f172a}
.pah-seo h2{font-size:1.25rem;margin:2em 0 .6em;color:#0f172a}
.pah-seo h3{font-size:1.05rem;margin:1.6em 0 .5em;color:#0f172a}
.pah-seo p{margin:.7em 0}
.pah-seo table{border-collapse:collapse;width:100%;margin:1em 0;font-size:14px}
.pah-seo th,.pah-seo td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;vertical-align:top}
.pah-seo th{background:#e2e8f0}
.pah-seo blockquote{margin:1em 0;padding:.6em 1em;border-left:4px solid #93c5fd;background:#eff6ff}
.pah-seo pre{background:#0f172a;color:#e2e8f0;padding:14px;border-radius:8px;overflow-x:auto;font-size:13px}
.pah-seo code{font-family:JetBrains Mono,ui-monospace,monospace;font-size:.92em}
.pah-seo ul,.pah-seo ol{margin:.7em 0;padding-left:1.5em}
.pah-seo li{margin:.35em 0}
.pah-seo .pah-meta{color:#475569;font-size:.9em;margin-bottom:1.2em}
.pah-seo .pah-crumbs{font-size:.85em;color:#64748b;margin-bottom:1em}
.pah-seo .pah-note{font-size:.85em;color:#64748b;border-top:1px solid #cbd5e1;margin-top:2.5em;padding-top:1em}
.pah-seo .pah-cols{columns:2;column-gap:2em}
@media (prefers-color-scheme:dark){.pah-seo{background:#0b1220;color:#cbd5e1}.pah-seo h1,.pah-seo h2,.pah-seo h3{color:#f1f5f9}.pah-seo a{color:#7dd3fc}.pah-seo th{background:#1e293b}.pah-seo th,.pah-seo td{border-color:#334155}.pah-seo blockquote{background:#0f172a;border-color:#1d4ed8}.pah-seo .pah-meta,.pah-seo .pah-crumbs{color:#94a3b8}.pah-seo .pah-note{border-color:#334155}}
@media (max-width:640px){.pah-seo .pah-cols{columns:1}}
</style>`;

export function articleShell(innerHtml: string): string {
  return `${ARTICLE_STYLE}\n<article class="pah-seo" id="pah-static-article" aria-label="Static site copy for search engines and no-JS readers">${innerHtml}</article>`;
}

function esc(value: string): string {
  return escapeHtmlAttr(value);
}

function usRankOf(appId: string): number {
  const usRank = FULL_CATALOG.rankings.find(
    (r) => r.appId === appId && r.country === 'us',
  );
  return usRank ? usRank.rank : 9999;
}

function usPriceOf(app: AppRecord): string {
  const usRow = FULL_CATALOG.rankings.find(
    (r) => r.appId === app.id && r.country === 'us' && r.price > 0,
  );
  return usRow ? usRow.formattedPrice : 'Paid';
}

function teardownLink(app: AppRecord): string {
  return `<a href="/teardown/${encodeURIComponent(app.teardownSlug ?? slugifyAppName(app.name, app.storeId, app.platform))}">${esc(app.name)}</a>`;
}

function countryCoverageTable(): string {
  const rows = ALLOWED_COUNTRIES.map((country) => {
    const meta = COUNTRY_META[country];
    const appsInMarket = FULL_CATALOG.rankings.filter((r) => r.country === country).length;
    return `<tr><td>${meta.nameEn} (${meta.code})</td><td>${meta.currency}</td><td>${appsInMarket}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Market</th><th>Currency</th><th>Paid chart apps tracked</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function categoryListings(): string {
  const byGenre = new Map<string, AppRecord[]>();
  for (const app of FULL_CATALOG.apps) {
    if (!app.teardownSlug) continue;
    const genre = app.primaryGenre || 'Utilities';
    const list = byGenre.get(genre) ?? [];
    list.push(app);
    byGenre.set(genre, list);
  }
  const genres = Array.from(byGenre.entries())
    .map(([genre, list]) => ({ genre, list, count: list.length }))
    .sort((a, b) => b.count - a.count);

  const sections = genres
    .map(({ genre, list, count }) => {
      const sorted = list
        .slice()
        .sort((a, b) => usRankOf(a.id) - usRankOf(b.id))
        .slice(0, 15);
      const items = sorted
        .map(
          (app) =>
            `<li>${teardownLink(app)} — ${esc(app.developer)} · ${esc(usPriceOf(app))} · ${app.platform === 'android' ? 'Android' : 'iOS'}</li>`,
        )
        .join('');
      const more =
        count > sorted.length
          ? `<p>…and ${count - sorted.length} more ${esc(genre)} teardowns in the <a href="/teardowns">interactive directory</a>.</p>`
          : '';
      return `<h3>${esc(genre)} <small>(${count} teardowns)</small></h3><ul>${items}</ul>${more}`;
    })
    .join('\n');
  return sections;
}

function genreStatsTable(): string {
  const byGenre = new Map<string, number>();
  for (const app of FULL_CATALOG.apps) {
    const genre = app.primaryGenre || 'Utilities';
    byGenre.set(genre, (byGenre.get(genre) ?? 0) + 1);
  }
  const top = Array.from(byGenre.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  const rows = top
    .map(([genre, count]) => `<tr><td>${esc(genre)}</td><td>${count}</td></tr>`)
    .join('');
  return `<table><thead><tr><th>Category</th><th>Paid apps tracked</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function featuredTeardownList(limit = 10): string {
  const withSlug = FULL_CATALOG.apps
    .filter((a) => a.teardownSlug)
    .slice()
    .sort((a, b) => usRankOf(a.id) - usRankOf(b.id))
    .slice(0, limit);
  const items = withSlug
    .map(
      (app) =>
        `<li>${teardownLink(app)} — ${esc(app.primaryGenre)} · ${esc(usPriceOf(app))} · ${app.averageRating.toFixed(1)}★ from ${app.ratingCount.toLocaleString('en-US')} ratings</li>`,
    )
    .join('');
  return `<ol>${items}</ol>`;
}

/** Home page: what the site is, methodology, market coverage, entry links. */
export function buildHomeArticle(): string {
  const inner = `
<h2>What is PaidAppHunt?</h2>
<p>PaidAppHunt is a market-intelligence library for indie and solo app developers. We track <strong>${FULL_CATALOG.apps.length.toLocaleString('en-US')} paid iOS &amp; Android apps</strong> across six storefronts (United States, Japan, United Kingdom, Germany, Hong Kong and Taiwan), and publish a forensic teardown for every one of them: who pays for it, why the paywall works, where the incumbent leaks 1–2 star reviews, and how many weeks a focused solo builder would need to ship a modern alternative.</p>
<p>Every listing combines public chart positions, storefront pricing, rating depth, release cadence and binary footprint into a single opportunity verdict — <em>PRIME_HIJACK</em> (strong demand, weak execution), <em>ZOMBIE_GOLDMINE</em> (proven evergreen demand, stale maintenance), <em>NICHE_WEDGE</em> (underserved sub-audience) or <em>CRAFT_FORTRESS</em> (excellent product, learn from it). The catalog is re-scanned automatically every four hours, so rankings, prices and staleness signals stay current.</p>
<p>${MODELED_DATA_DISCLAIMER} Read the full methodology notes alongside each teardown.</p>

<h2>The six markets we cover</h2>
${countryCoverageTable()}
<p>Each market page lists the paid chart apps tracked for that storefront, with local-currency pricing and per-country demand signals: <a href="/market/us">US</a> · <a href="/market/jp">Japan</a> · <a href="/market/gb">UK</a> · <a href="/market/de">Germany</a> · <a href="/market/hk">Hong Kong</a> · <a href="/market/tw">Taiwan</a>.</p>

<h2>Category coverage</h2>
${genreStatsTable()}

<h2>Featured teardowns</h2>
${featuredTeardownList(10)}
<p>Browse all ${FULL_CATALOG.apps.filter((a) => a.teardownSlug).length.toLocaleString('en-US')} teardowns in the <a href="/teardowns">directory</a>, study proven solo founders in <a href="/cases">success cases</a>, open the <a href="/insights">market intelligence dashboard</a>, or pick battle-tested open-source building blocks in the <a href="/arsenal">GitHub arsenal</a>.</p>

<p class="pah-note">PaidAppHunt data comes from public App Store and Google Play charts. Teardowns are independent market research for educational purposes and are not affiliated with, or endorsed by, the app developers or publishers mentioned.</p>`;
  return articleShell(inner);
}

/** /teardowns: category-grouped static listing of the whole catalog. */
export function buildTeardownsIndexArticle(): string {
  const count = FULL_CATALOG.apps.filter((a) => a.teardownSlug).length;
  const inner = `
<h1>Paid App Teardown Directory — ${count.toLocaleString('en-US')} forensic reports</h1>
<p>Every tracked paid iOS and Android app gets a full teardown: willingness-to-pay anatomy, the incumbent's core loop and where it cracks, cross-region pricing arbitrage, 1–2 star review forensics, and a solo-build MVP blueprint with starter code. The listing below groups the library by category; the <a href="/teardowns">interactive directory</a> adds search, filtering by market, price band, difficulty and architecture.</p>
${categoryListings()}
<p class="pah-note">${MODELED_DATA_DISCLAIMER}</p>`;
  return articleShell(inner);
}

/** /cases: digest of every published case study with links. */
export function buildCasesIndexArticle(): string {
  const items = SEED_CASE_STUDIES.map(
    (c) => `<h3><a href="/cases/${encodeURIComponent(c.slug)}">${esc(c.productName)}</a> — ${esc(c.revenueLabel)}</h3>
<p>${esc(c.founderName)} · ${esc(c.category)} · ${esc(c.monetizationModel)} · ${esc(c.buildTimeLabel)} build · team of ${esc(c.teamSize)}. ${esc(c.summary)}</p>`,
  ).join('\n');
  const inner = `
<h1>Indie Developer Success Case Studies</h1>
<p>Deep dives into profitable solo and small-team app businesses: the monetization math, the zero-CAC distribution playbook, and the exact tech stack behind each product. Each case links to the full study.</p>
${items}
<p class="pah-note">Case figures are as reported by the founders in public interviews and posts; labels like revenue ranges are editorial summaries of those sources.</p>`;
  return articleShell(inner);
}

interface SimpleSection {
  heading: string;
  body: string;
}

/** Generic informational article shell for /insights, /arsenal, /digest. */
export function buildSimpleArticle(
  h1: string,
  intro: string,
  sections: SimpleSection[],
): string {
  const sectionHtml = sections
    .map((s) => `<h2>${esc(s.heading)}</h2>\n${s.body}`)
    .join('\n');
  return articleShell(
    `<h1>${esc(h1)}</h1>\n<p>${intro}</p>\n${sectionHtml}\n<p class="pah-note">${MODELED_DATA_DISCLAIMER}</p>`,
  );
}

export function buildInsightsArticle(): string {
  return buildSimpleArticle(
    'Paid App Market Intelligence Dashboard',
    'The <a href="/insights">interactive big screen</a> visualizes the whole catalog: an opportunity scatter matrix (hijack score vs. build difficulty), category revenue breakdown, a six-market ARPU heatmap, and the zombie cash-cow radar for apps still charting years after their last update.',
    [
      {
        heading: 'What the dashboard answers',
        body: `<ul>
<li>Which categories concentrate proven upfront-payer demand right now</li>
<li>Which markets (US, JP, GB, DE, HK, TW) over- or under-index for a given niche</li>
<li>Which charting apps have gone stale — proven demand with fading execution, the classic indie wedge</li>
<li>Where price bands sit in each category, so you can position above or below the incumbents deliberately</li>
</ul>`,
      },
      {
        heading: 'How to read it',
        body: `<p>The dashboard is generated from the same four-hourly scan that powers the <a href="/teardowns">teardown directory</a>: ${FULL_CATALOG.apps.length.toLocaleString('en-US')} paid apps, their cross-market chart ranks, local prices and rating depth. ${MODELED_DATA_DISCLAIMER}</p>`,
      },
    ],
  );
}

export function buildArsenalArticle(): string {
  const toolCount = FULL_CATALOG.githubTools.length;
  return buildSimpleArticle(
    'The GitHub Indie Arsenal',
    `A curated arsenal of ${toolCount} battle-tested open-source repositories — iOS Swift, Android Kotlin, on-device SQLite, paywall and receipt-validation stacks — each mapped to the exact paid-app mechanic it helps you ship. Browse the full list in the <a href="/arsenal">interactive arsenal</a>.`,
    [
      {
        heading: 'Why an arsenal, not a link dump',
        body: `<p>Every repo is matched to a teardown playbook: if the teardown says the winning wedge is a local-first SwiftUI sleep tracker with HealthKit sync, the arsenal surfaces the HealthKit utilities, GRDB persistence recipes and StoreKit 2 paywall references that de-risk exactly that build. Repos are synced from GitHub metadata so stars, license and last-commit signals stay current.</p>`,
      },
      {
        heading: 'Start here',
        body: `<ul>
<li>On-device persistence patterns (SQLite / GRDB / Room / SQLDelight) for zero-backend paid apps</li>
<li>StoreKit 2 and Google Play Billing paywall implementations used by shipping indie apps</li>
<li>Background sync, widgets and Watch/Wear companions that paid users rate 5★ for</li>
</ul>`,
      },
    ],
  );
}

/** Dispatches the static article for a top-level route, if it has one. */
export function buildStaticArticle(pathname: string): string | undefined {
  switch (pathname) {
    case '/':
      return buildHomeArticle();
    case '/teardowns':
      return buildTeardownsIndexArticle();
    case '/cases':
      return buildCasesIndexArticle();
    case '/insights':
      return buildInsightsArticle();
    case '/arsenal':
      return buildArsenalArticle();
    case '/digest':
      return buildDigestArticle();
    default:
      return undefined;
  }
}

export function buildDigestArticle(): string {
  return buildSimpleArticle(
    'The Weekly Paid App Intelligence Digest',
    'Every Monday, the digest compresses the four-hourly scans into one briefing: newly charting paid apps, the week\u2019s biggest cross-region pricing gaps, teardowns with a changed verdict, and one actionable indie playbook.',
    [
      {
        heading: 'What each issue includes',
        body: `<ul>
<li>New entrants to the six paid charts, with first-scan teardown verdicts</li>
<li>Price moves and regional gaps worth localizing for</li>
<li>Zombie-watch: proven apps whose update staleness crossed a threshold</li>
<li>One deep-dive playbook: category economics plus an MVP blueprint</li>
</ul>`,
      },
      {
        heading: 'How to subscribe',
        body: `<p>Subscribe from the <a href="/digest">digest page</a> in the app. Back numbers stay browsable so you can replay how a niche heated up before it charted.</p>`,
      },
    ],
  );
}

function relatedAppsFor(app: AppRecord, limit = 5): AppRecord[] {
  return FULL_CATALOG.apps
    .filter(
      (a) =>
        a.teardownSlug &&
        a.id !== app.id &&
        a.primaryGenre.toLowerCase() === app.primaryGenre.toLowerCase(),
    )
    .slice()
    .sort((a, b) => usRankOf(a.id) - usRankOf(b.id))
    .slice(0, limit);
}

/**
 * Teardown detail article: breadcrumbs, full public markdown rendered as
 * semantic HTML (no truncation), related teardowns, disclaimer.
 */
export function buildTeardownArticle(
  app: AppRecord,
  teardown: TeardownRecord,
  usPrice?: number,
): string {
  const { publicMarkdown } = splitTeardownMarkdown(teardown.markdownContent);
  const related = relatedAppsFor(app);
  const relatedHtml = related.length
    ? `<h2>More ${esc(app.primaryGenre)} teardowns</h2><ul>${related
        .map((r) => `<li>${teardownLink(r)} — ${esc(usPriceOf(r))} · ${esc(r.developer)}</li>`)
        .join('')}</ul>`
    : '';
  const atAGlance = `<h2>At a glance</h2>
<table><tbody>
<tr><th>App</th><td>${esc(app.name)} by ${esc(app.developer)}</td></tr>
<tr><th>Platform</th><td>${app.platform === 'android' ? 'Android (Google Play)' : 'iOS (App Store)'}</td></tr>
<tr><th>Category</th><td>${esc(app.primaryGenre)}</td></tr>
<tr><th>Reference price</th><td>${typeof usPrice === 'number' && usPrice > 0 ? `${esc(usPrice.toFixed(2))} USD` : esc(usPriceOf(app))}</td></tr>
<tr><th>Store rating</th><td>${app.averageRating.toFixed(1)}★ from ${app.ratingCount.toLocaleString('en-US')} ratings</td></tr>
<tr><th>Solo build difficulty</th><td>${app.soloBuildDifficulty}/10 · est. ${app.estimatedMvpWeeks} weeks to MVP</td></tr>
<tr><th>Backend dependency</th><td>${esc(String(app.backendDependency).replace(/_/g, ' '))}</td></tr>
<tr><th>First released</th><td>${esc(app.releaseDate)}</td></tr>
</tbody></table>`;
  const inner = `
<nav class="pah-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/teardowns">Teardowns</a> › ${esc(app.primaryGenre)} › ${esc(app.name)}</nav>
<h1>${esc(teardown.title)}</h1>
<p class="pah-meta">${esc(app.developer)} · ${esc(app.primaryGenre)} · ${app.platform === 'android' ? 'Android (Google Play)' : 'iOS (App Store)'}${typeof usPrice === 'number' && usPrice > 0 ? ` · ${esc(usPrice.toFixed(2))} USD reference price` : ''} · ${app.averageRating.toFixed(1)}★ (${app.ratingCount.toLocaleString('en-US')} ratings) · est. solo MVP: ${app.estimatedMvpWeeks} weeks</p>
${atAGlance}
${markdownToHtml(publicMarkdown)}
${relatedHtml}
<p class="pah-note">${MODELED_DATA_DISCLAIMER} Pro members unlock the gated sections (1–2★ review forensics, starter code, ASO keywords) inside the interactive report.</p>`;
  return articleShell(inner);
}

/** Case study detail article: breadcrumbs, summary, full markdown body. */
export function buildCaseArticle(caseStudy: IndieCaseStudy): string {
  const others = SEED_CASE_STUDIES.filter((c) => c.slug !== caseStudy.slug).slice(0, 5);
  const otherHtml = others.length
    ? `<h2>More success cases</h2><ul>${others
        .map(
          (c) =>
            `<li><a href="/cases/${encodeURIComponent(c.slug)}">${esc(c.productName)}</a> — ${esc(c.revenueLabel)}</li>`,
        )
        .join('')}</ul>`
    : '';
  const inner = `
<nav class="pah-crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/cases">Success cases</a> › ${esc(caseStudy.productName)}</nav>
<h1>${esc(caseStudy.title)}</h1>
<p class="pah-meta">${esc(caseStudy.founderName)} · ${esc(caseStudy.productName)} · ${esc(caseStudy.revenueLabel)} · ${esc(caseStudy.category)} · ${esc(caseStudy.buildTimeLabel)} build · team of ${esc(caseStudy.teamSize)} · stack: ${esc(caseStudy.techStack.join(', '))}</p>
<p>${esc(caseStudy.summary)}</p>
${markdownToHtml(caseStudy.markdownContent)}
${otherHtml}
<p class="pah-note">Case figures are as publicly reported by the founder; see grounding sources inside the full case.</p>`;
  return articleShell(inner);
}

function marketApps(country: CountryCode): Array<{ app: AppRecord; rank: number; price: string }> {
  const appById = new Map(FULL_CATALOG.apps.map((a) => [a.id, a]));
  return FULL_CATALOG.rankings
    .filter((r) => r.country === country && appById.get(r.appId)?.teardownSlug)
    .map((r) => ({
      app: appById.get(r.appId)!,
      rank: r.rank,
      price: r.formattedPrice,
    }))
    .sort((a, b) => a.rank - b.rank);
}

/**
 * Standalone, fully-static market hub page (not SPA-dependent) served by the
 * edge middleware for /market/{us|jp|gb|de|hk|tw}.
 */
export function buildMarketPageDocument(
  country: CountryCode,
  origin = 'https://paidapphunt.icu',
): string {
  const meta = COUNTRY_META[country];
  const apps = marketApps(country);
  const top = apps.slice(0, 30);
  const rows = top
    .map(
      (entry) =>
        `<tr><td>#${entry.rank}</td><td>${teardownLink(entry.app)}</td><td>${esc(entry.app.developer)}</td><td>${esc(entry.price)}</td><td>${entry.app.platform === 'android' ? 'Android' : 'iOS'}</td></tr>`,
    )
    .join('');

  const byGenre = new Map<string, number>();
  for (const entry of apps) {
    const genre = entry.app.primaryGenre || 'Utilities';
    byGenre.set(genre, (byGenre.get(genre) ?? 0) + 1);
  }
  const genreRows = Array.from(byGenre.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([genre, count]) => `<li>${esc(genre)}: ${count} paid chart apps</li>`)
    .join('');

  const marketLinks = ALLOWED_COUNTRIES.filter((c) => c !== country)
    .map((c) => `<a href="/market/${c}">${COUNTRY_META[c].nameEn}</a>`)
    .join(' · ');

  const title = `Top Paid Apps in ${meta.nameEn} (${meta.code}) — PaidAppHunt`;
  const description = `The ${apps.length} paid iOS & Android apps PaidAppHunt tracks on the ${meta.nameEn} storefront: chart ranks, local prices in ${meta.currency}, and a forensic teardown for each.`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"/>
<meta name="robots" content="index, follow"/>
<link rel="canonical" href="${esc(origin)}/market/${country}"/>
<meta property="og:type" content="website"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:url" content="${esc(origin)}/market/${country}"/>
<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        url: `${origin}/market/${country}`,
        description,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${origin}/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Radar', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Markets', item: `${origin}/teardowns` },
          { '@type': 'ListItem', position: 3, name: meta.nameEn, item: `${origin}/market/${country}` },
        ],
      },
    ],
  })}</script>
${ARTICLE_STYLE}
</head>
<body>
<article class="pah-seo">
<nav class="pah-crumbs" aria-label="Breadcrumb"><a href="/">PaidAppHunt</a> › <a href="/teardowns">Teardowns</a> › ${meta.nameEn} market</nav>
<h1>Top Paid Apps in ${meta.nameEn} (${meta.code})</h1>
<p class="pah-meta">${apps.length.toLocaleString('en-US')} paid chart apps · prices in ${meta.currency} · rescanned every 4 hours</p>
<p>This is the ${meta.nameEn} storefront hub of PaidAppHunt, a teardown library covering ${FULL_CATALOG.apps.length.toLocaleString('en-US')} paid iOS and Android apps across six markets. Each app below links to a full forensic teardown: willingness-to-pay anatomy, cross-region pricing arbitrage, 1–2 star review forensics and a solo-build MVP blueprint. For search and filtering, open the <a href="/teardowns">interactive directory</a>.</p>
<h2>Paid chart, ranked</h2>
<table><thead><tr><th>Rank</th><th>App</th><th>Developer</th><th>Local price</th><th>Platform</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Category mix on this storefront</h2>
<ul>${genreRows}</ul>
<h2>Other markets</h2>
<p>${marketLinks}</p>
<p class="pah-note">${MODELED_DATA_DISCLAIMER}</p>
</article>
</body>
</html>`;
}
