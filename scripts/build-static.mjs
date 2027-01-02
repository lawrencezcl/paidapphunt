import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  extractStorefrontCode,
  formatAppHeadlinePrice,
  formatLocalPrice,
  ratingSourceLabel,
} from './lib/currency.mjs';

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

const SITE_URL = (process.env.VITE_SITE_URL || 'https://paidapphunt.com').replace(/\/+$/, '');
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
  :root {
    color-scheme: light dark;
    --bg: light-dark(#f4f6f9, #060911);
    --bg-radial: light-dark(
      radial-gradient(circle at 42% 45%, #ffffff 0%, #f1f5f9 62%, #e2e8f0 100%),
      radial-gradient(circle at 42% 45%, #121c33 0%, #090d17 56%, #04060b 100%)
    );
    --surface: light-dark(rgba(255, 255, 255, 0.84), rgba(11, 16, 28, 0.78));
    --surface-solid: light-dark(#ffffff, #0e1422);
    --surface-muted: light-dark(rgba(15, 23, 42, 0.05), rgba(148, 163, 184, 0.09));
    --border: light-dark(rgba(15, 23, 42, 0.10), rgba(148, 163, 184, 0.16));
    --border-strong: light-dark(rgba(15, 23, 42, 0.18), rgba(148, 163, 184, 0.28));
    --fg: light-dark(#0f172a, #f1f5f9);
    --fg-strong: light-dark(#0f172a, #f8fafc);
    --fg-body: light-dark(#1e293b, #cbd5e1);
    --fg-muted: light-dark(#475569, #94a3b8);
    --fg-subtle: light-dark(#64748b, #64748b);
    --accent: light-dark(#b45309, #fbbf24);
    --accent-fg: light-dark(#ffffff, #090d17);
    --cool: light-dark(#0284c7, #38bdf8);
    --link: light-dark(#0369a1, #7dd3fc);
    --good: light-dark(#059669, #34d399);
    --bad: light-dark(#dc2626, #f87171);
    --new: light-dark(#7c3aed, #a78bfa);
    --cta-bg: light-dark(#0284c7, #0ea5e9);
    --cta-bg-hover: light-dark(#0369a1, #38bdf8);
    --cta-fg: light-dark(#ffffff, #04121f);
    --card: light-dark(#ffffff, #0f172a);
    --card-inset: light-dark(#f8fafc, #0b1220);
    --tint: light-dark(rgba(2, 132, 199, 0.06), rgba(14, 165, 233, 0.08));
    --tint-hover: light-dark(rgba(2, 132, 199, 0.10), rgba(14, 165, 233, 0.14));
    --badge-bg: light-dark(rgba(2, 132, 199, 0.10), rgba(56, 189, 248, 0.12));
    --badge-bg-hover: light-dark(rgba(2, 132, 199, 0.16), rgba(56, 189, 248, 0.22));
    --badge-border: light-dark(rgba(2, 132, 199, 0.35), rgba(56, 189, 248, 0.45));
  }
  :root:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; }
  :root:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0 20px 48px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    background-color: var(--bg);
    background-image: var(--bg-radial);
    background-attachment: fixed;
    color: var(--fg-body); line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 780px; margin: 0 auto; }
  a { color: var(--link); text-decoration: none; }
  a:hover { text-decoration: underline; }
  header.site {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 0; border-bottom: 1px solid var(--border); margin-bottom: 28px;
  }
  header.site .brand { font-weight: 800; font-size: 18px; color: var(--fg-strong); letter-spacing: .2px; }
  header.site .brand span { color: var(--cool); }
  header.site nav a { margin-left: 18px; font-size: 13px; color: var(--fg-muted); }
  h1 { font-size: 26px; line-height: 1.25; margin: 0 0 6px; color: var(--fg-strong); }
  h2 { font-size: 16px; margin: 32px 0 10px; color: var(--fg); text-transform: uppercase; letter-spacing: .08em; }
  .subtitle { color: var(--fg-muted); font-size: 14px; margin: 0 0 24px; }
  .meta-line { color: var(--fg-subtle); font-size: 12px; margin: 0 0 24px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th { text-align: left; color: var(--fg-subtle); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  td { padding: 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  td.rank { color: var(--fg-subtle); font-variant-numeric: tabular-nums; width: 34px; }
  td.price { color: var(--accent); font-variant-numeric: tabular-nums; white-space: nowrap; width: 84px; }
  .app-cell { display: flex; align-items: center; gap: 10px; }
  .app-cell img { width: 34px; height: 34px; border-radius: 8px; flex: none; background: var(--surface-muted); }
  .app-cell .dev { color: var(--fg-subtle); font-size: 12px; }
  .delta { font-size: 11px; font-weight: 700; white-space: nowrap; }
  .delta.up { color: var(--good); }
  .delta.down { color: var(--bad); }
  .delta.new { color: var(--new); }
  .delta.flat { color: var(--fg-subtle); }
  .rating { color: var(--accent); white-space: nowrap; width: 92px; }
  .rating .count { color: var(--fg-subtle); font-size: 11px; }
  .facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin: 20px 0; }
  .fact { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; }
  .fact .k { color: var(--fg-subtle); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
  .fact .v { color: var(--fg); font-size: 15px; font-weight: 600; margin-top: 2px; }
  .hero { display: flex; gap: 16px; align-items: flex-start; }
  .hero img { width: 96px; height: 96px; border-radius: 20px; background: var(--surface-muted); flex: none; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 16px 0; padding: 0; list-style: none; }
  .chips li { background: var(--card); border: 1px solid var(--border); border-radius: 999px; padding: 4px 12px; font-size: 12px; color: var(--fg-muted); }
  .chips li a { color: var(--link); }
  .footnote { color: var(--fg-subtle); font-size: 12px; margin-top: 40px; }
  footer.markets { margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--border); }
  footer.markets .label { color: var(--fg-subtle); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 10px; }
  footer.markets a { display: inline-block; margin: 0 14px 8px 0; font-size: 13px; color: var(--fg-muted); }
  .cta { display: inline-block; margin-top: 20px; background: var(--cta-bg); color: var(--cta-fg); font-weight: 700; border-radius: 10px; padding: 10px 18px; }
  .cta:hover { background: var(--cta-bg-hover); text-decoration: none; }
  .cta-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 18px 0 6px; }
  .cta-row .cta { margin-top: 0; }
  .cta.secondary { background: var(--card); color: var(--fg); border: 1px solid var(--border-strong); }
  .cta.secondary:hover { background: var(--surface-muted); text-decoration: none; }
  .teardown-card {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    margin: 18px 0; padding: 14px 18px; border-radius: 12px;
    border: 1px solid var(--badge-border); background: var(--tint);
    color: var(--fg-strong); text-decoration: none;
  }
  .teardown-card:hover { background: var(--tint-hover); text-decoration: none; }
  .teardown-card .td-kicker { color: var(--cool); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .teardown-card .td-title { font-size: 15px; font-weight: 700; margin-top: 3px; color: var(--fg-strong); }
  .teardown-card .td-meta { color: var(--fg-muted); font-size: 12px; margin-top: 3px; }
  .teardown-card .td-arrow { color: var(--cool); font-size: 13px; font-weight: 700; white-space: nowrap; }
  .td-badge {
    display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 6px;
    border: 1px solid var(--badge-border); background: var(--badge-bg);
    color: var(--link); font-size: 11px; font-weight: 600; vertical-align: middle; white-space: nowrap;
  }
  .td-badge:hover { background: var(--badge-bg-hover); text-decoration: none; }
  .app-name-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
  .rating .src { color: var(--fg-muted); font-size: 10px; }
  .about-card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; margin: 16px 0; }
  .about-card h2 { margin: 0 0 8px; text-transform: none; letter-spacing: 0; font-size: 17px; color: var(--fg-strong); }
  .about-card p, .about-card li { color: var(--fg-body); font-size: 14px; line-height: 1.7; }
  .about-card ul { margin: 8px 0 0; padding-left: 1.4em; }
  .notfound-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin: 24px 0; }
  .notfound-card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; }
  .notfound-card h2 { margin: 0 0 10px; font-size: 13px; color: var(--fg-muted); }
  .notfound-card ul { list-style: none; padding: 0; margin: 0; }
  .notfound-card li { margin: 6px 0; font-size: 14px; }
  header.site { flex-wrap: wrap; gap: 10px; }
  header.site nav { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
  header.site nav a { margin-left: 0; }
  footer.markets .site-links { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border); display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px; }
  footer.markets .site-links a { margin: 0; color: var(--fg-body); }
  .tag-teardowns { list-style: none; padding: 0; margin: 10px 0 18px; }
  .tag-teardowns li { padding: 9px 0; border-bottom: 1px solid var(--border); font-size: 14px; }
  .tag-teardowns .meta { color: var(--fg-subtle); font-size: 12px; }
  .td-tagbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 14px 0 0; padding: 0; list-style: none; font-size: 12px; }
  .td-tagbar .td-tagbar-label { color: var(--fg-subtle); font-weight: 700; margin-right: 2px; }
  .td-tagbar a { display: inline-block; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--border); background: var(--card); color: var(--fg-muted); text-decoration: none; }
  .td-tagbar a:hover { color: var(--fg); border-color: var(--border-strong); text-decoration: none; }
  .td-stats-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 12px; }
  .td-views:empty { display: none; }
`;

const EXTRA_CSS = `
  header.site nav { flex-wrap: wrap; row-gap: 6px; }
  .rk-crumb { font-size: 12px; color: var(--fg-subtle); margin-bottom: 10px; }
  .rk-chip { display:inline-block; font-size:12px; padding:4px 10px; border:1px solid var(--border); border-radius:999px; color:var(--fg-muted); background:var(--surface-solid); }
  .rk-chip.active { border-color: var(--cool); color: var(--cool); font-weight:700; }
  .rk-chips { display:flex; flex-wrap:wrap; gap:6px; margin: 12px 0 20px; }
  .rk-table-wrap { overflow-x:auto; border:1px solid var(--border); border-radius:12px; background: var(--card); }
  .rk-table { font-size: 13px; min-width: 560px; }
  .rk-table th { padding: 9px 8px; white-space: nowrap; }
  .rk-table td { padding: 8px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .rk-table tr:last-child td { border-bottom: none; }
  .rk-table td.r { text-align:right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rk-rank { font-weight:700; color: var(--fg-strong); font-variant-numeric: tabular-nums; white-space: nowrap; width: 52px; }
  .rk-est { color: var(--fg-subtle); font-weight:400; }
  .rk-name a { font-weight:600; color: var(--fg); }
  .rk-dev { display:block; font-size: 11px; color: var(--fg-subtle); margin-top:1px; }
  .rk-up { color: var(--good); font-weight:700; font-size:12px; }
  .rk-down { color: var(--bad); font-weight:700; font-size:12px; }
  .rk-new { color: var(--new); font-weight:700; font-size:11px; }
  .rk-flat { color: var(--fg-subtle); font-size:12px; }
  .rk-box { border:1px solid var(--border); background: var(--card); border-radius:12px; padding:14px 16px; margin: 18px 0; font-size:13px; color:var(--fg-muted); line-height:1.7; }
  .rk-box h2 { margin: 0 0 8px; }
  .rk-cards { display:grid; grid-template-columns: repeat(auto-fill,minmax(230px,1fr)); gap:10px; margin: 14px 0 22px; }
  .rk-card { border:1px solid var(--border); background:var(--card); border-radius:12px; padding:12px 14px; }
  .rk-card a.cc { font-weight:700; color:var(--fg); font-size:15px; }
  .rk-card .top { font-size:12px; color:var(--fg-muted); margin-top:4px; }
  .rk-card .links { margin-top:8px; display:flex; flex-wrap:wrap; gap:4px 10px; font-size:11px; }
  .rk-stat-grid { display:grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin: 14px 0 22px; }
  .rk-stat { border:1px solid var(--border); background: var(--card); border-radius: 12px; padding: 10px 12px; }
  .rk-stat b { display:block; font-size: 20px; color: var(--fg-strong); }
  .rk-stat span { font-size: 11px; color: var(--fg-subtle); }
  .rk-bounded { border-left: 3px solid var(--accent); padding-left: 10px; color: var(--fg-muted); }
  .rk-table i { display:block; font-style:normal; font-size:11px; color: var(--fg-subtle); }
  .rk-table td:first-child { font-weight:700; color: var(--fg-strong); white-space:nowrap; font-variant-numeric: tabular-nums; }
  .rk-table td .u { color: var(--good); font-weight:700; }
  .rk-table td .d { color: var(--bad); font-weight:700; }
  .rk-table td .n { color: var(--new); font-weight:700; font-size:11px; }
  .rk-table td .f { color: var(--fg-subtle); }
  .rk-table td .e { color: var(--fg-subtle); }
  .rk-table td:last-child, .rk-table td:nth-last-child(2), .rk-table td:nth-last-child(3) { white-space:nowrap; font-variant-numeric: tabular-nums; }
  .rk-table i { display:block; font-style:normal; font-size:11px; color: var(--fg-subtle); }
  .rk-table td:first-child { font-weight:700; color: var(--fg-strong); white-space:nowrap; font-variant-numeric: tabular-nums; }
  .rk-table td .u { color: var(--good); font-weight:700; }
  .rk-table td .d { color: var(--bad); font-weight:700; }
  .rk-table td .n { color: var(--new); font-weight:700; font-size:11px; }
  .rk-table td .f { color: var(--fg-subtle); }
  .rk-table td .e { color: var(--fg-subtle); }
  .rk-table td:last-child, .rk-table td:nth-last-child(2), .rk-table td:nth-last-child(3) { white-space:nowrap; font-variant-numeric: tabular-nums; }
  .daily-meta { font-size:12px; color: var(--fg-subtle); margin-bottom:18px; }
`;

function pageHead({ title, description, canonicalPath, jsonLd, ogImage, robots = 'index,follow', includeCanonical = true, lang = 'en' }) {
  const canonical = canonicalPath ? `${SITE_URL}${canonicalPath}` : '';
  const ogImg = ogImage || `${SITE_URL}/og-image.png`;
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <script>
      try {
        var s = localStorage.getItem('color-scheme');
        if (s === 'light' || s === 'dark') {
          document.querySelector('meta[name="color-scheme"]').content = s;
        }
      } catch (e) {}
    </script>
    <meta name="robots" content="${escapeHtml(robots)}" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    ${includeCanonical && canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ''}
    <meta property="og:site_name" content="PaidAppHunt" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    ${includeCanonical && canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}" />` : ''}
    <meta property="og:image" content="${escapeHtml(ogImg)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImg)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="alternate" type="application/rss+xml" title="PaidAppHunt Price Drops RSS" href="/rss/price-drops.xml" />
    <link rel="alternate" type="application/rss+xml" title="PaidAppHunt Chart Movers RSS" href="/rss/movers.xml" />
    ${jsonLd ? `<script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>` : ''}
    <!-- Google Tag Manager -->
    <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
    new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
    j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
    'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
    })(window,document,'script','dataLayer','GTM-5WTTQ959');</script>
    <!-- End Google Tag Manager -->
    <style>${PAGE_CSS}</style>
    <style>${EXTRA_CSS}</style>
  </head>
  <body>
    <div class="wrap">
      <header class="site">
        <a class="brand" href="/">Paid<span>App</span>Hunt</a>
        <nav>
          <a href="/">Globe</a>
          <a href="/rankings/">Top 500</a>
          <a href="/ppp/">PPP</a>
          <a href="/category/">Categories</a>
          <a href="/tag/">Tags</a>
          <a href="/daily/">Daily</a>
          <a href="/teardown/">Teardowns</a>
          <a href="/paywall/">Paywalls</a>
          <a href="/analytics/">Analytics</a>
          <a href="/about/">About</a>
          <a href="https://solocasebook.com/" target="_blank" rel="noopener">SoloCasebook</a>
          <a href="/submit">Submit</a>
        </nav>
      </header>`;
}

function pageFooter(dataDate, marketLinks) {
  const marketList = marketLinks
    .map(({ code, en }) => `<a href="/rankings/${code}/">${escapeHtml(en)}</a>`)
    .join('\n      ');
  return `<footer class="markets">
      <div class="label">All 40 country hubs</div>
      ${marketList}
      <div class="site-links">
        <a href="/">3D 热度地球</a>
        <a href="/teardown/">深度拆解</a>
        <a href="/rankings/">各国 Top 500 榜单</a>
        <a href="/daily/">每日榜单报告</a>
        <a href="/ppp/">PPP 定价生成器</a>
        <a href="/vs/">VS 对比与替代品</a>
        <a href="/paywall/">Paywall 索引</a>
        <a href="/category/">分类榜单</a>
        <a href="/tag/">场景标签</a>
        <a href="/analytics/">阅读与搜索分析</a>
        <a href="/rss/price-drops.xml">RSS 降价</a>
        <a href="/submit">提交收录</a>
        <a href="/about/">关于 / 隐私 / 免责</a>
        <a href="https://solocasebook.com/" target="_blank" rel="noopener">SoloCasebook 出海案例库</a>
      </div>
    </footer>
    <p class="footnote">
      Data snapshot: ${escapeHtml(dataDate)} · Apple App Store Top Paid / Grossing RSS &amp; iTunes Lookup API, refreshed daily at 02:00 UTC.
      Prices show local-currency storefront prefixes; USD equivalents are approximate. Ratings reflect the indicated storefront lookup (typically US).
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

const NEWSLETTER_ENDPOINT = String(process.env.VITE_NEWSLETTER_ENDPOINT || '/api/newsletter').trim();

// Compute US USD Top 20 paid-app median per canonical genreId (PAH-R10)
function computeMedian(values) {
  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : Number(((clean[mid - 1] + clean[mid]) / 2).toFixed(2));
}

const usCategoryMedians = new Map();
{
  const usCharts = markets.us?.charts || {};
  for (const [chartKey, rows] of Object.entries(usCharts)) {
    if (!chartKey.startsWith('paid:')) continue;
    const gId = chartKey.slice('paid:'.length);
    if (!gId || gId === 'all') continue;
    const usdPrices = (rows || [])
      .filter((r) => Number(r.r) <= 20 && String(r.cur || '').toUpperCase() === 'USD' && Number(r.usd) > 0)
      .map((r) => Number(r.usd));
    const med = computeMedian(usdPrices);
    if (med !== null && usdPrices.length >= 3) {
      usCategoryMedians.set(gId, { medianUsd: med, sampleCount: usdPrices.length });
    }
  }
}

const topAppIds = [...paidOccurrences.entries()]
  .filter(([id]) => apps[id])
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, TOP_APPS_LIMIT)
  .map(([id]) => id);
const topAppSet = new Set(topAppIds.map((id) => String(id)));

// ---------------------------------------------------------------------------
// Preload teardown metadata (content/teardowns/*.md) so /app/ and /market/
// pages can emit bidirectional internal links to /teardown/<slug>/ (PAH-R02).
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

// Curated tag metadata (public/data/tags.json) — written by scripts/build-tags.mjs.
// Needed here for teardown article tag chips, related-by-tag links, and tag hubs.
const TAGS_FILE = path.resolve('public/data/tags.json');
let tagsData = null;
try {
  if (fs.existsSync(TAGS_FILE)) tagsData = JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8'));
} catch (err) {
  console.warn(`build-static: failed to parse ${TAGS_FILE} (${err.message}) — tag metadata skipped`);
}
const indexableTagCount = (tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : []).filter((t) => t && t.indexable).length || 0;
const teardownTagsBySlug =
  tagsData && tagsData.teardownTags && typeof tagsData.teardownTags === 'object'
    ? tagsData.teardownTags
    : {};
const tagMetaById = new Map(
  (tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : []).map((t) => [String(t.id), t]),
);
function tagLabelFor(tagId) {
  const meta = tagMetaById.get(String(tagId));
  return meta ? String(meta.labelZh || meta.labelEn || tagId) : String(tagId);
}
function articleTagsFor(slug) {
  const ids = teardownTagsBySlug[slug];
  return Array.isArray(ids) ? ids.map((id) => ({ id: String(id), label: tagLabelFor(id) })) : [];
}

const teardownPreloaded = (fs.existsSync(TEARDOWN_CONTENT_DIR)
  ? fs.readdirSync(TEARDOWN_CONTENT_DIR).filter((f) => f.toLowerCase().endsWith('.md')).sort()
  : []
).map((file) => {
  const slug = file.replace(/\.md$/i, '');
  const { data, body } = parseMarkdownFrontMatter(
    fs.readFileSync(path.join(TEARDOWN_CONTENT_DIR, file), 'utf8'),
  );
  const appId = String(data.app_id || '').replace(/\D/g, '');
  const linkedApp = appId ? apps[appId] : undefined;
  const genreId = String(data.genre || (linkedApp ? linkedApp.genreId : '') || '').trim();
  const realWordCount = String(body || '').replace(/\s+/g, '').length;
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
    wordCount: realWordCount || Number(data.word_count) || 0,
    tags: articleTagsFor(slug).map((t) => t.id),
    icon: linkedApp && linkedApp.icon ? linkedApp.icon : '',
    rawBody: body,
  };
}).sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

const teardownByAppId = new Map();
for (const doc of teardownPreloaded) {
  if (doc.appId && !teardownByAppId.has(doc.appId)) {
    teardownByAppId.set(doc.appId, doc);
  }
}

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
      const td = teardownByAppId.get(String(row.id));
      const tdBadge = td
        ? `<a class="td-badge" href="/teardown/${td.slug}/">拆解 ↗</a>`
        : '';
      const sfCode = extractStorefrontCode(app?.storeUrl);
      const rating = app && app.rating && app.ratingCount
        ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount)}</span> <span class="src">${escapeHtml(sfCode ? `${sfCode}` : 'Store')}</span>`
        : '—';
      const priceLabel = formatLocalPrice(row.p, row.cur || currency);
      return `        <tr>
          <td class="rank">#${row.r}</td>
          <td><div class="app-cell">${icon}<div><div class="app-name-row"><a href="/app/${row.id}/">${escapeHtml(name)}</a>${tdBadge}</div><div class="dev">${escapeHtml(developer)}</div></div></div></td>
          <td class="price">${escapeHtml(priceLabel)}</td>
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
          <tr><th>Rank</th><th>App</th><th>Price</th><th>Rating (source)</th><th>Δ Rank</th></tr>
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
const CATEGORY_GENRE_BY_ID = new Map(CATEGORY_GENRES_SSG.map((g) => [g.id, g]));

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
  const headlinePrice = formatAppHeadlinePrice(app);
  const priceRangeLabel =
    minUsd !== null && maxUsd !== null && minUsd !== maxUsd
      ? `~$${minUsd.toFixed(2)} – $${maxUsd.toFixed(2)}`
      : headlinePrice || (minUsd !== null ? `~$${minUsd.toFixed(2)}` : '—');
  const ratingSrc = ratingSourceLabel(app.storeUrl, 'en');
  const storeHref = appStoreLink(appId);
  const td = teardownByAppId.get(appId);
  const teardownCardHtml = td
    ? `      <a class="teardown-card" href="/teardown/${td.slug}/">
        <div>
          <div class="td-kicker">深度拆解 · 简体中文长文</div>
          <div class="td-title">${escapeHtml(td.title)}</div>
          <div class="td-meta">阅读约 ${Intl.NumberFormat('en').format(td.wordCount)} 字深度拆解 · ${escapeHtml(td.date)} 发布</div>
        </div>
        <span class="td-arrow">立即阅读 →</span>
      </a>`
    : '';

  const description = appDescription(app, footprint, occurrenceCount);
  const title = clampText(`${app.name} — Paid iOS App · Price & ${countryCount}-Country Footprint · PaidAppHunt`, 60);

  // Category Top 20 Median comparison (US USD only — PAH-R10)
  const storeIsUs = !app.storeUrl || /apps\.apple\.com\/us\/app\//i.test(app.storeUrl);
  const genreMedianInfo = storeIsUs && Number(app.usPrice) > 0 ? usCategoryMedians.get(String(app.genreId || '')) : null;
  let medianCompareHtml = '';
  if (genreMedianInfo && genreMedianInfo.medianUsd > 0) {
    const diffPct = Math.round(((Number(app.usPrice) - genreMedianInfo.medianUsd) / genreMedianInfo.medianUsd) * 100);
    const diffText =
      diffPct === 0
        ? 'at median'
        : diffPct > 0
          ? `+${diffPct}% above median`
          : `${Math.abs(diffPct)}% below median`;
    medianCompareHtml = `      <p class="meta-line">Category Top 20 median (US USD, n=${genreMedianInfo.sampleCount}): <strong>$${genreMedianInfo.medianUsd.toFixed(2)}</strong> · This app: <strong>$${Number(app.usPrice).toFixed(2)}</strong> (${escapeHtml(diffText)})</p>`;
  }

  const footprintRows = [...footprint.entries()]
    .sort((a, b) => a[1].rank - b[1].rank)
    .map(([code, f]) => {
      const m = markets[code];
      const formatted = formatLocalPrice(f.price, f.cur || m?.cur);
      return `        <tr>
          <td><a href="/rankings/${code}/">${escapeHtml(m ? m.en : code)}</a></td>
          <td class="rank">#${f.rank}</td>
          <td class="price">${escapeHtml(formatted)}</td>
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
  const genreMeta = CATEGORY_GENRE_BY_ID.get(String(app.genreId || ''));
  const pppPrice = Number(app.usPrice) > 0 ? Number(app.usPrice) : (minUsd ?? null);

  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <div class="hero">
        ${iconImg}
        <div>
          <h1>${escapeHtml(app.name)}</h1>
          <p class="subtitle">${escapeHtml(app.developer)} · ${escapeHtml(app.genreName || 'iOS app')} · Paid (upfront)</p>
        </div>
      </div>
      <div class="cta-row">
        <a class="cta" href="${escapeHtml(storeHref)}" target="_blank" rel="noopener noreferrer">Open in App Store ↗</a>
        ${td ? `<a class="cta secondary" href="/teardown/${td.slug}/">阅读约 ${Intl.NumberFormat('en').format(td.wordCount)} 字深度拆解 →</a>` : ''}
        ${genreMeta && pppPrice && pppPrice > 0 ? `<a class="cta secondary" href="/ppp/${genreMeta.slug}/?price=${pppPrice.toFixed(2)}">40 国 PPP 定价模拟 →</a>` : ''}
        ${genreMeta ? `<a class="cta secondary" href="/category/${genreMeta.slug}/">${escapeHtml(genreMeta.name)} Hub →</a>` : ''}
      </div>
${teardownCardHtml}
      <ul class="chips">
        <li>${occurrenceCount} chart appearances</li>
        <li>${countryCount} / 40 countries</li>
        ${app.rating && app.ratingCount ? `<li>★ ${app.rating.toFixed(1)} (${Intl.NumberFormat('en').format(app.ratingCount)} ${escapeHtml(ratingSrc)})</li>` : ''}
        ${app.version ? `<li>v${escapeHtml(app.version)}</li>` : ''}
        ${app.updatedDate ? `<li>updated ${escapeHtml(app.updatedDate)}</li>` : ''}
      </ul>
      <div class="facts">
        <div class="fact"><div class="k">Price range (USD est.)</div><div class="v">${escapeHtml(priceRangeLabel)}</div></div>
        <div class="fact"><div class="k">${escapeHtml(extractStorefrontCode(app.storeUrl) === 'US' || !extractStorefrontCode(app.storeUrl) ? 'US price' : `${extractStorefrontCode(app.storeUrl)} price`)}</div><div class="v">${escapeHtml(headlinePrice)}</div></div>
        <div class="fact"><div class="k">Country footprint</div><div class="v">${countryCount} / 40</div></div>
        <div class="fact"><div class="k">Released</div><div class="v">${escapeHtml(app.releaseDate || '—')}</div></div>
      </div>
${medianCompareHtml}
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

const SPA_MARKET_DEEPLINK = (cc) => `/rankings/${cc}/`;
const CATEGORY_HUB_TOP_N = 50;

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
      const appHref = topAppSet.has(rec.id) ? `/app/${rec.id}/` : app?.storeUrl || appStoreLink(rec.id);
      const relAttr = topAppSet.has(rec.id) ? '' : ' target="_blank" rel="noopener nofollow"';
      const td = teardownByAppId.get(rec.id);
      const tdBadge = td ? `<a class="td-badge" href="/teardown/${td.slug}/">拆解 ↗</a>` : '';
      const sfCode = extractStorefrontCode(app?.storeUrl);
      const rating = app && app.rating && app.ratingCount
        ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount)}</span> <span class="src">${escapeHtml(sfCode || 'Store')}</span>`
        : '—';
      const usdRange =
        rec.minUsd !== null && rec.maxUsd !== null
          ? rec.minUsd === rec.maxUsd
            ? `~$${rec.minUsd.toFixed(2)}`
            : `~$${rec.minUsd.toFixed(2)}–${rec.maxUsd.toFixed(2)}`
          : '—';
      return `        <tr>
          <td class="rank">${i + 1}</td>
          <td><div class="app-cell">${icon}<div><div class="app-name-row"><a href="${escapeHtml(appHref)}"${relAttr}>${escapeHtml(name)}</a>${tdBadge}</div><div class="dev">${escapeHtml(developer)}</div></div></div></td>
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
    url: topAppSet.has(rec.id) ? `${SITE_URL}/app/${rec.id}/` : apps[rec.id]?.storeUrl || appStoreLink(rec.id),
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
    .map(([code, m]) => `<li><a href="/rankings/${code}/">${escapeHtml(m.en || code)}</a></li>`)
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
// Front-matter and metadata were preloaded above into `teardownPreloaded`.
// ---------------------------------------------------------------------------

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

function stripHtmlTags(raw) {
  return String(raw || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function addHeadingIdsAndToc(html) {
  const toc = [];
  let idx = 0;
  const withIds = String(html || '').replace(/<h2>([\s\S]*?)<\/h2>/g, (full, inner) => {
    idx += 1;
    const id = `sec-${idx}`;
    const label = stripHtmlTags(inner);
    if (label) toc.push({ id, label });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html: withIds, toc };
}

function extractTakeawayLessons(rawBody, summary) {
  const lines = String(rawBody || '').split(/\r?\n/);
  const inLessonSection = [];
  let capturing = false;
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (/可复制|可借鉴|经验|操作手册|清单/.test(line)) {
        capturing = true;
        continue;
      }
      if (capturing) break;
    }
    if (capturing) {
      const trimmed = line.trim();
      const boldLead = /^\*\*\s*\d+[.、]\s*([^*\n]+?)(?:[。！!？?]\s*)?\*\*/.exec(trimmed);
      const numBold = /^\d+[.、]\s+\*\*([^*]+)\*\*/.exec(trimmed);
      const bulletBold = /^[-*]\s+\*\*([^*]+)\*\*/.exec(trimmed);
      const numPlain = /^\d+[.、]\s+([^（(。；\n]{8,56})/.exec(trimmed);
      const raw = boldLead?.[1] || numBold?.[1] || bulletBold?.[1] || numPlain?.[1];
      if (raw) {
        const clean = raw.trim().replace(/[。！!：:]+$/, '');
        if (clean.length >= 6 && !inLessonSection.includes(clean)) {
          inLessonSection.push(clean);
        }
      }
    }
  }
  const picks = inLessonSection.slice(0, 3);
  if (picks.length >= 3) return picks;

  // Fallback: concise sentences split from frontmatter summary
  const clauses = String(summary || '')
    .split(/[。；]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 10);
  while (picks.length < 3 && clauses.length > 0) {
    const next = clauses.shift();
    if (!picks.includes(next)) picks.push(clampText(next, 64));
  }
  return picks.length > 0 ? picks.slice(0, 3) : ['专注买断定价，保持极低边际成本', '深度绑定系统能力与自然搜索口碑', '跨 40 国验证本地化定价弹性'];
}

function buildQuickRead(doc, rawBody) {
  const app = doc.appId ? apps[doc.appId] : undefined;
  const fp = doc.appId ? appFootprint.get(doc.appId) : undefined;
  const occ = doc.appId ? (paidOccurrences.get(doc.appId) || 0) : 0;
  const countryCount = fp ? fp.size : 0;
  const headline = app ? formatAppHeadlinePrice(app) : '买断制';
  const twEntry = fp ? fp.get('tw') : undefined;
  const jpEntry = fp ? fp.get('jp') : undefined;
  const localParts = [];
  if (twEntry) localParts.push(`台区 ${formatLocalPrice(twEntry.price, twEntry.cur || 'TWD')}`);
  if (jpEntry) localParts.push(`日区 ${formatLocalPrice(jpEntry.price, jpEntry.cur || 'JPY')}`);
  const pricing = localParts.length > 0
    ? `${headline} 买断（美区基准；${localParts.join('、')}）`
    : `${headline} 一次性买断`;

  const firstSentence = String(doc.summary || '').split('。')[0] || `${doc.appName} 的核心护城河与增长结构`;
  const moat = clampText(firstSentence, 96);
  const lessons = extractTakeawayLessons(rawBody, doc.summary);
  const ratingText = app && app.rating && app.ratingCount
    ? `${app.rating.toFixed(1)}★（${Intl.NumberFormat('en').format(app.ratingCount)} ${ratingSourceLabel(app.storeUrl, 'zh')}）`
    : '详见商店元数据';
  const dataScope = `${dataDate} 快照 · 覆盖 ${countryCount}/40 国（总榜+主分类榜共 ${occ} 次现身）· ${ratingText}`;
  return { pricing, moat, lessons, dataScope };
}

const teardownDocs = teardownPreloaded.map(({ rawBody, ...meta }) => {
  const rendered = renderMarkdownBody(rawBody);
  const { html, toc } = addHeadingIdsAndToc(rendered);
  const quickRead = buildQuickRead(meta, rawBody);
  return {
    ...meta,
    bodyHtml: html,
    toc,
    quickRead,
  };
});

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
  tags: doc.tags || [],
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
      tags: doc.tags || [],
      toc: doc.toc,
      quickRead: doc.quickRead,
      html: doc.bodyHtml,
    }),
    'utf8',
  );
}

const TEARDOWN_ARTICLE_CSS = `
  html { scroll-behavior: smooth; }
  .wrap { max-width: 1080px; }
  .td-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 28px; align-items: start; }
  @media (min-width: 980px) {
    .td-layout { grid-template-columns: minmax(0, 1fr) 230px; }
  }
  article.teardown { min-width: 0; max-width: 780px; }
  article.teardown h1 { font-size: 29px; line-height: 1.4; }
  article.teardown .prose { font-size: 17px; line-height: 1.75; color: var(--fg-body); margin-top: 28px; }
  article.teardown .prose p { margin: 1.2em 0; }
  article.teardown .prose h2 { text-transform: none; letter-spacing: 0; font-size: 23px; line-height: 1.45; margin: 52px 0 14px; color: var(--fg); scroll-margin-top: 20px; }
  article.teardown .prose h3 { text-transform: none; letter-spacing: 0; font-size: 19px; margin: 36px 0 10px; color: var(--fg); }
  article.teardown .prose h4, article.teardown .prose h5, article.teardown .prose h6 { text-transform: none; letter-spacing: 0; font-size: 17px; margin: 28px 0 8px; color: var(--fg); }
  article.teardown .prose ul, article.teardown .prose ol { margin: 1.2em 0; padding-left: 1.7em; }
  article.teardown .prose li { margin: .5em 0; }
  article.teardown .prose strong { color: var(--fg); }
  article.teardown .prose blockquote { margin: 1.5em 0; padding: 12px 18px; border-left: 3px solid var(--cool); background: var(--card); border-radius: 0 10px 10px 0; color: var(--fg-muted); }
  article.teardown .prose blockquote p { margin: .35em 0; }
  article.teardown .prose code { background: var(--card-inset); border: 1px solid var(--border); border-radius: 6px; padding: 1px 6px; font-size: .9em; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  article.teardown .prose pre { background: var(--card-inset); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; overflow-x: auto; line-height: 1.6; margin: 1.5em 0; }
  article.teardown .prose pre code { background: none; border: none; padding: 0; font-size: .92em; }
  article.teardown .prose table { margin: 1.6em 0; display: block; overflow-x: auto; }
  article.teardown .prose hr { border: 0; border-top: 1px solid var(--border); margin: 40px 0; }
  .qr-card { margin: 20px 0; padding: 16px 18px; border-radius: 14px; border: 1px solid var(--badge-border); background: var(--card); }
  .qr-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .qr-badge { color: var(--cool); font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .qr-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .qr-actions a { font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-strong); color: var(--fg-strong); background: var(--surface-muted); }
  .qr-actions a.primary { background: var(--cta-bg); border-color: var(--cta-bg); color: var(--cta-fg); }
  .qr-actions a:hover { text-decoration: none; opacity: .9; }
  .qr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
  .qr-cell { background: var(--card-inset); border: 1px solid var(--border); border-radius: 10px; padding: 11px 13px; font-size: 13px; line-height: 1.55; }
  .qr-cell .k { color: var(--fg-strong); font-weight: 700; margin-bottom: 4px; font-size: 12px; }
  .qr-cell .v { color: var(--fg-body); margin: 0; }
  .qr-cell ul { margin: 4px 0 0; padding-left: 1.3em; color: var(--fg-body); }
  .toc-mobile { display: block; margin: 16px 0; border: 1px solid var(--border); border-radius: 10px; background: var(--card); padding: 10px 14px; font-size: 13px; }
  .toc-mobile summary { cursor: pointer; font-weight: 700; color: var(--fg); }
  .toc-mobile ul { list-style: none; padding: 0; margin: 8px 0 0; }
  .toc-mobile li { margin: 6px 0; }
  .toc-sidebar { display: none; }
  @media (min-width: 980px) {
    .toc-mobile { display: none; }
    .toc-sidebar { display: block; position: sticky; top: 20px; border: 1px solid var(--border); border-radius: 12px; background: var(--card); padding: 14px 16px; font-size: 13px; }
    .toc-sidebar .toc-title { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--fg-subtle); font-weight: 700; margin-bottom: 10px; }
    .toc-sidebar a { display: block; color: var(--fg-muted); padding: 4px 0 4px 8px; border-left: 2px solid transparent; line-height: 1.45; }
    .toc-sidebar a.active { color: var(--cool); border-left-color: var(--cool); font-weight: 600; }
    .toc-sidebar a:hover { color: var(--fg); text-decoration: none; }
  }
  .nl-box { margin: 36px 0 12px; padding: 18px; border: 1px solid var(--border); border-radius: 12px; background: var(--card); }
  .nl-box .nl-label { font-size: 13px; font-weight: 700; color: var(--fg); margin-bottom: 10px; }
  .nl-box .nl-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .nl-box input[type="email"] { flex: 1; min-width: 200px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--surface-solid); color: var(--fg-strong); font-size: 13px; }
  .nl-box button { padding: 8px 16px; border-radius: 8px; border: 0; background: var(--accent); color: var(--accent-fg); font-size: 13px; font-weight: 700; cursor: pointer; }
  .nl-box .nl-msg { margin: 8px 0 0; font-size: 12px; color: var(--fg-muted); }
  article.teardown ul.rel { list-style: none; padding: 0; margin: 10px 0 0; }
  article.teardown ul.rel li { padding: 11px 0; border-bottom: 1px solid var(--border); }
  article.teardown ul.rel li:last-child { border-bottom: none; }
  article.teardown ul.rel a { font-weight: 600; font-size: 15px; }
  article.teardown ul.rel .rel-meta { display: block; color: var(--fg-subtle); font-size: 12px; margin-top: 3px; }
`;

let teardownPagesWritten = 0;
for (const doc of teardownDocs) {
  const canonicalPath = `/teardown/${doc.slug}/`;
  const wordCountLabel = `${Intl.NumberFormat('en').format(doc.wordCount)} 字`;

  const articleTags = articleTagsFor(doc.slug);
  const myTagIds = new Set(articleTags.map((t) => t.id));
  const related = teardownDocs
    .filter((d) => d.slug !== doc.slug)
    .map((d) => ({
      d,
      shared: (d.tags || []).reduce((n, id) => (myTagIds.has(id) ? n + 1 : n), 0),
    }))
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        b.d.date.localeCompare(a.d.date) ||
        a.d.slug.localeCompare(b.d.slug),
    )
    .slice(0, 6)
    .map((entry) => entry.d);

  const tagBarHtml = articleTags.length
    ? `        <ul class="td-tagbar" aria-label="文章标签">
          <li class="td-tagbar-label">标签</li>
          ${articleTags
            .map((tg) => `<li><a href="/search?tag=${encodeURIComponent(tg.id)}">${escapeHtml(tg.label)}</a></li>`)
            .join('\n          ')}
        </ul>`
    : '';

  const viewStatsHtml = `        <p class="meta-line td-stats-row"><span class="td-views" data-view-slug="${escapeHtml(doc.slug)}"></span><a href="/analytics/">阅读量与搜索分析 →</a></p>`;

  const viewScriptHtml = `      <script>
      (function(){
        var slug = ${JSON.stringify(doc.slug)};
        var nodes = document.querySelectorAll('[data-view-slug="' + slug + '"]');
        if (!nodes.length) return;
        function fmt(n){ try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); } }
        function render(d){
          if (!d || !d.ok) return;
          var total = Number(d.total) || 0;
          var today = Number(d.today) || 0;
          var text = '阅读 ' + fmt(total) + (today > 0 ? ' · 今日 ' + fmt(today) : '');
          for (var i = 0; i < nodes.length; i++) nodes[i].textContent = text;
        }
        var key = 'pah_tv_' + slug;
        var seen = false;
        try { seen = window.sessionStorage.getItem(key) === '1'; } catch (e) {}
        if (seen) {
          fetch('/api/track/views?slug=' + encodeURIComponent(slug), { credentials: 'omit' })
            .then(function(r){ return r.ok ? r.json() : null; })
            .then(render)
            .catch(function(){});
          return;
        }
        fetch('/api/track/view', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'omit',
          body: JSON.stringify({ slug: slug, kind: 'teardown' })
        })
          .then(function(r){ return r.ok ? r.json() : null; })
          .then(function(d){
            if (d && d.ok) {
              try { window.sessionStorage.setItem(key, '1'); } catch (e) {}
              render(d);
            }
          })
          .catch(function(){});
      })();
      </script>`;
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

  const hasStaticAppPage = Boolean(doc.appId && topAppSet.has(doc.appId));
  const iconImg = doc.icon ? `<img src="${escapeHtml(doc.icon)}" alt="${escapeHtml(doc.appName)} icon" />` : '';
  const globeCta = doc.appId
    ? `      <div class="cta-row">
        ${hasStaticAppPage ? `<a class="cta" href="/app/${doc.appId}/">查看榜单/元数据 →</a>` : '<a class="cta" href="/paywall/">浏览 Paywall 索引 →</a>'}
        <a class="cta secondary" href="${escapeHtml(appStoreLink(doc.appId))}" target="_blank" rel="noopener noreferrer">Open in App Store ↗</a>
      </div>`
    : '';

  const qrCardHtml = `      <section class="qr-card" aria-label="3 分钟速读卡">
        <div class="qr-head">
          <span class="qr-badge">3 分钟速读卡</span>
          <div class="qr-actions">
            ${doc.appId ? `<a class="primary" href="${escapeHtml(appStoreLink(doc.appId))}" target="_blank" rel="noopener noreferrer">Open in App Store ↗</a>` : ''}
            ${hasStaticAppPage ? `<a href="/app/${doc.appId}/">查看榜单/元数据 →</a>` : ''}
          </div>
        </div>
        <div class="qr-grid">
          <div class="qr-cell"><div class="k">定价策略</div><p class="v">${escapeHtml(doc.quickRead.pricing)}</p></div>
          <div class="qr-cell"><div class="k">核心打法 / 护城河</div><p class="v">${escapeHtml(doc.quickRead.moat)}</p></div>
          <div class="qr-cell"><div class="k">3 条可抄经验</div><ul>${doc.quickRead.lessons.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul></div>
          <div class="qr-cell"><div class="k">数据口径与抓取时间</div><p class="v">${escapeHtml(doc.quickRead.dataScope)}</p></div>
        </div>
      </section>`;

  const tocMobileHtml = doc.toc.length
    ? `      <details class="toc-mobile">
        <summary>文章目录（${doc.toc.length} 节）</summary>
        <ul>${doc.toc.map((t) => `<li><a href="#${t.id}">${escapeHtml(t.label)}</a></li>`).join('')}</ul>
      </details>`
    : '';

  const tocSidebarHtml = doc.toc.length
    ? `    <aside class="toc-sidebar" aria-label="文章目录">
      <div class="toc-title">目录</div>
      <nav>${doc.toc.map((t) => `<a href="#${t.id}">${escapeHtml(t.label)}</a>`).join('')}</nav>
    </aside>`
    : '';

  const newsletterHtml = `      <form class="nl-box" data-endpoint="${escapeHtml(NEWSLETTER_ENDPOINT)}" novalidate>
        <div class="nl-label">每周一发 1 封《本周 3 个值得抄的付费 App 异动》</div>
        <div class="nl-row">
          <input type="text" name="website" tabindex="-1" autocomplete="off" style="display:none" aria-hidden="true" />
          <input type="email" name="email" placeholder="you@example.com" required />
          <button type="submit">订阅</button>
        </div>
        <p class="nl-msg" role="status"></p>
      </form>
      <script>
      (function(){
        var links = document.querySelectorAll('.toc-sidebar a');
        var heads = Array.prototype.map.call(links, function(a){ return document.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
        if ('IntersectionObserver' in window && heads.length) {
          var obs = new IntersectionObserver(function(entries){
            entries.forEach(function(en){
              if (en.isIntersecting) {
                links.forEach(function(a){ a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id); });
              }
            });
          }, { rootMargin: '-15% 0px -70% 0px' });
          heads.forEach(function(h){ obs.observe(h); });
        }
        var form = document.querySelector('.nl-box');
        if (form) {
          form.addEventListener('submit', function(e){
            e.preventDefault();
            var hp = form.querySelector('input[name="website"]').value.trim();
            var msg = form.querySelector('.nl-msg');
            if (hp) { msg.textContent = '已收到请求。'; return; }
            var email = form.querySelector('input[name="email"]').value.trim();
            if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) { msg.textContent = '请输入有效的邮箱地址。'; return; }
            var ep = (form.getAttribute('data-endpoint') || '/api/newsletter').trim();
            msg.textContent = '提交中…';
            fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, source: 'teardown_${escapeHtml(doc.slug)}', website: hp }) })
              .then(function(r){
                if (r.status === 429) { msg.textContent = '提交过于频繁，请稍后再试。'; return; }
                if (!r.ok) { msg.textContent = '提交暂时失败，请稍后重试或发邮件至 submit@paidapphunt.com。'; return; }
                return r.json().catch(function(){ return {}; }).then(function(d){
                  msg.textContent = d && d.alreadySubscribed ? '你已在订阅名单中，周一见！' : '订阅成功，周一见！';
                  form.querySelector('input[name="email"]').value = '';
                });
              })
              .catch(function(){ msg.textContent = '提交暂时失败，请稍后重试或发邮件至 submit@paidapphunt.com。'; });
          });
        }
      })();
      </script>`;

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

  const html = `${pageHead({ title, description, canonicalPath, jsonLd, ogImage: doc.icon || undefined, lang: 'zh-CN' })}
    <style>${TEARDOWN_ARTICLE_CSS}</style>
    <div class="td-layout">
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
          ${hasStaticAppPage ? `<li><a href="/app/${doc.appId}/">${escapeHtml(doc.appName)} 数据档案</a></li>` : ''}
          ${doc.appId ? `<li><a href="${escapeHtml(appStoreLink(doc.appId))}" target="_blank" rel="noopener noreferrer">Open in App Store ↗</a></li>` : ''}
        </ul>
${tagBarHtml}
${viewStatsHtml}
${qrCardHtml}
${tocMobileHtml}
        <div class="prose">
${doc.bodyHtml}
        </div>
${globeCta}
${newsletterHtml}
${viewScriptHtml}
${relatedHtml}
      </article>
${tocSidebarHtml}
    </div>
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
        ${(doc.tags || []).length ? `<p class="ttags">${doc.tags.map((id) => `<a href="/search?tag=${encodeURIComponent(id)}">${escapeHtml(tagLabelFor(id))}</a>`).join('')}</p>` : ''}
      </article>`,
    )
    .join('\n');

  const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
    <style>
  .tcard { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px; margin: 14px 0; }
  .tcard h3 { margin: 0 0 8px; font-size: 18px; line-height: 1.5; color: var(--fg); }
  .tcard .tsum { color: var(--fg-muted); font-size: 14px; line-height: 1.7; margin: 0 0 10px; }
  .tcard .tmeta { color: var(--fg-subtle); font-size: 12px; margin: 0; }
  .tcard .tmeta .sep { margin: 0 6px; color: var(--fg-subtle); }
  .tcard .ttags { display: flex; flex-wrap: wrap; gap: 6px; margin: 9px 0 0; }
  .tcard .ttags a { font-size: 11px; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-muted); color: var(--fg-muted); text-decoration: none; }
  .tcard .ttags a:hover { color: var(--fg); text-decoration: none; }
    </style>
      <h1>付费 App 深度拆解</h1>
      <p class="subtitle">面向独立开发者与个人站长的万字级付费 App 研究长文 — 定价策略 · 40 国市场足迹 · 产品护城河 · 可复制经验。</p>
      <p class="meta-line">共 ${teardownDocs.length} 篇 · 数据底座：40 国 App Store Top Paid 每日快照 · <a href="/paywall/">按墙型/试用期/价格带筛选 Paywall →</a> · <a href="/search">全文检索 →</a> · <a href="/ppp/">PPP 定价器 →</a> · <a href="/vs/">对比与替代品 →</a></p>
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

const TAG_HUB_LIMIT = 60;
const TAG_MIN_APPS = 15;
const TAG_HUB_TOP_N = 50;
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

if (!tagsData) {
  console.log('build-static: public/data/tags.json not found — skipping /tag/ hub pages');
} else {
  const tagsRaw = tagsData;

  const eligibleTags = normalizeTagEntries(tagsRaw);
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
        const td = teardownByAppId.get(rec.id);
        const tdBadge = td ? `<a class="td-badge" href="/teardown/${td.slug}/">拆解 ↗</a>` : '';
        const sfCode = extractStorefrontCode(app?.storeUrl);
        const rating =
          app && app.rating && app.ratingCount
            ? `${app.rating.toFixed(1)}★ <span class="count">${Intl.NumberFormat('en').format(app.ratingCount)}</span> <span class="src">${escapeHtml(sfCode || 'Store')}</span>`
            : '—';
        const usdLabel =
          rec.minUsd !== null && rec.maxUsd !== null
            ? rec.minUsd === rec.maxUsd
              ? `~$${rec.minUsd.toFixed(2)}`
              : `~$${rec.minUsd.toFixed(2)}–${rec.maxUsd.toFixed(2)}`
            : app ? formatAppHeadlinePrice(app) : '—';
        return `        <tr>
          <td class="rank">${i + 1}</td>
          <td><div class="app-cell">${icon}<div><div class="app-name-row"><a href="${escapeHtml(appHref)}"${relAttr}>${escapeHtml(name)}</a>${tdBadge}</div><div class="dev">${escapeHtml(developer)}</div></div></div></td>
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

    const relatedSlugs = Array.isArray(tagsRaw.teardownInverted?.[tag.slug])
      ? tagsRaw.teardownInverted[tag.slug]
      : [];
    const tagTeardowns = relatedSlugs
      .map((slug) => teardownDocs.find((d) => d.slug === slug))
      .filter(Boolean)
      .slice(0, 12);
    const tagTeardownsHtml = tagTeardowns.length
      ? `      <h2>深度拆解文章（${tagTeardowns.length} 篇）</h2>
      <ul class="tag-teardowns">
      ${tagTeardowns
        .map(
          (d) =>
            `<li><a href="/teardown/${d.slug}/">${escapeHtml(d.title)}</a> <span class="meta">— ${escapeHtml(d.appName)} · ${escapeHtml(d.date)}</span></li>`,
        )
        .join('\n      ')}
      </ul>`
      : '';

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

    const isGenreAlias = tag.slug.startsWith('genre-');
    const html = `${pageHead({ title, description, canonicalPath, jsonLd, ogImage, robots: isGenreAlias ? 'noindex,follow' : 'index,follow' })}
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
${tagTeardownsHtml}
      <p><a href="/search">Search &amp; filter the full catalog →</a></p>
      <a class="cta" href="/">Open the interactive 40-country globe →</a>
${pageFooter(dataDate, marketLinks)}`;

    const dir = path.join(DIST_DIR, 'tag', tag.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    if (!isGenreAlias) {
      tagHubUrls.push({ path: canonicalPath, priority: '0.6', changefreq: 'weekly', lastmod: dataDate });
    }
    tagPagesWritten += 1;
  }

  const hubTags = eligibleTags.filter((t) => !t.slug.startsWith('genre-'));
  if (hubTags.length > 0) {
    const canonicalPath = '/tag/';
    const title = `Curated Paid iOS App Tags (${hubTags.length} Hubs) · PaidAppHunt`;
    const description = clampText(
      `Browse ${hubTags.length} curated, high-signal paid iOS app topic hubs built from 40-country App Store Top Paid chart snapshots. Updated ${dataDate}.`,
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
          numberOfItems: hubTags.length,
          itemListElement: hubTags.map((tag, idx) => ({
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
    const linksHtml = hubTags
      .map(
        (tag) =>
          `<li><a href="/tag/${tag.slug}/">${escapeHtml(tag.label)}</a> — ${tag.appIds.length} tracked paid apps</li>`,
      )
      .join('\n      ');
    const html = `${pageHead({ title, description, canonicalPath, jsonLd })}
      <h1>Curated Paid App Tags</h1>
      <p class="subtitle">${hubTags.length} indexable topic hubs (minimum ${TAG_MIN_APPS} tracked paid apps per tag). For App Store genre rollups, see <a href="/category/">14 category hubs</a>.</p>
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
// About / Privacy / Disclaimer trust page: /about/ (PAH-R04)
// ---------------------------------------------------------------------------

{
  const canonicalPath = '/about/';
  const title = '关于 PaidAppHunt · 数据来源、隐私说明与免责声明';
  const description = 'PaidAppHunt 站点定位、Apple App Store 公开数据来源说明、本地存储隐私政策、退款规则与联系邮箱 submit@paidapphunt.com。';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        inLanguage: 'zh-CN',
        dateModified: dataDate,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '关于 / 隐私 / 免责', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };
  const aboutHtml = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'zh-CN' })}
      <h1>关于 PaidAppHunt</h1>
      <p class="subtitle">面向独立开发者与产品研究者的全球付费 App 榜单观察与逆向拆解站（中英双语数据 + 中文万字拆解）。</p>
      <p class="meta-line">最近更新：${escapeHtml(dataDate)} · 联系邮箱：<a href="mailto:submit@paidapphunt.com">submit@paidapphunt.com</a></p>

      <section class="about-card">
        <h2>1. 站点定位</h2>
        <p>PaidAppHunt 每日追踪全球 40 个国家/地区的 Apple App Store 买断付费榜（Top Paid）、内购畅销榜（Top Grossing）与细分分类榜，帮独立开发者快速回答三个问题：哪些付费 App 正在被真金白银持续购买？不同市场定价差多少？有哪些可复用的产品定位、买断定价与跨国打法？</p>
      </section>

      <section class="about-card">
        <h2>2. 数据来源与免责声明</h2>
        <ul>
          <li>所有排名、价格、版本与商店元数据均来自公开的 Apple App Store RSS 与 iTunes Lookup API，并非实时收入审计或私域财务数据。</li>
          <li>各国榜单价格优先保留当地商店牌价并附明确币种前缀（如 <code>NT$</code>、<code>MX$</code>、<code>CL$</code>、<code>CO$</code>、<code>HK$</code>、<code>S$</code>、<code>A$</code>、<code>CA$</code>、<code>NZ$</code>）；美元等值均为近似汇率换算（基准 <code>${escapeHtml(snapshot.fxDate || dataDate)}</code>）。</li>
          <li>评分与评价数来自对应区属的 iTunes Lookup（多数应用为美区 <code>US ratings</code>，页面均标注区属来源），不代表全球所有商店的累计总评数。</li>
          <li>深度拆解中的销量/营收区间属于基于公开指标的第三方估算与研究推断，仅供参考。PaidAppHunt 为独立研究项目，与 Apple Inc. 及所列任何 App 开发者均无隶属关系。</li>
        </ul>
      </section>

      <section class="about-card">
        <h2>3. 隐私与退款规则</h2>
        <ul>
          <li><strong>本地收藏与偏好</strong>：你的收藏夹、异动快照、语言与深浅色主题仅保存在当前浏览器的 <code>localStorage</code> 中，免登录、不上传服务器。</li>
          <li><strong>访问与基础统计</strong>：自有阅读与搜索遥测不保存原始 IP、User-Agent、第一方跟踪 Cookie 或可识别个人信息；访客去重仅用加盐 SHA-256 截断哈希，搜索词会归一化并脱敏邮箱与长数字，仅以聚合形式展示在<a href="/analytics/">阅读与搜索分析</a>页。站点另接入 Google Tag Manager（<code>GTM-5WTTQ959</code>）用于基础流量统计。</li>
          <li><strong>周报邮箱</strong>：如你自愿提交周报订阅，邮箱仅用于发送每周《本周 3 个值得抄的付费 App 异动》，可随时退订或联系删除。</li>
          <li><strong>付费收录退款（如启用）</strong>：当前默认开放免费排队收录与邮件定制拆解咨询；若后续开启在线付费快速收录，未通过人工审核的申请将 100% 原路全额退款。</li>
        </ul>
      </section>

      <section class="about-card">
        <h2>4. 联系方式</h2>
        <p>收录申请、挂徽章加速、定制万字拆解、数据勘误或隐私/删除请求，请发邮件至：<a href="mailto:submit@paidapphunt.com"><strong>submit@paidapphunt.com</strong></a>。</p>
      </section>

      <div class="cta-row">
        <a class="cta" href="/">打开 40 国 3D 热度地球 →</a>
        <a class="cta secondary" href="/teardown/">阅读深度拆解</a>
        <a class="cta secondary" href="/submit">提交收录</a>
      </div>
${pageFooter(dataDate, marketLinks)}`;
  fs.mkdirSync(path.join(DIST_DIR, 'about'), { recursive: true });
  fs.writeFileSync(path.join(DIST_DIR, 'about', 'index.html'), aboutHtml, 'utf8');
  console.log('build-static: wrote dist/about/index.html');
}

// ---------------------------------------------------------------------------
// Anonymous analytics dashboard: /analytics/ (views + search keyword analytics)
// Reads GET /api/analytics/overview?days=7|30|90 (Cloudflare Pages Function + D1).
// All figures are aggregates; the static shell renders instantly with placeholders.
// ---------------------------------------------------------------------------

{
  const canonicalPath = '/analytics/';
  const title = '阅读量与搜索关键词分析 · PaidAppHunt';
  const description = clampText(
    `PaidAppHunt 匿名聚合分析看板：${teardownDocs.length} 篇付费 App 深度拆解的阅读量排行与每日趋势，全站搜索关键词、零结果搜索词与点击率分析。`,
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
        inLanguage: 'zh-CN',
        dateModified: dataDate,
        isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '阅读量与搜索分析', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const analyticsCss = `
  .an-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 18px 0 14px; font-size: 13px; color: var(--fg-muted); }
  .an-range { border: 1px solid var(--border); background: var(--surface-solid); color: var(--fg); border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .an-range.is-active { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .an-status { margin-left: auto; color: var(--fg-subtle); font-size: 12px; }
  .an-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 8px 0 22px; }
  .an-kpi { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
  .an-kpi .k { font-size: 11px; color: var(--fg-subtle); font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  .an-kpi .v { font-size: 24px; font-weight: 700; color: var(--fg); margin-top: 6px; font-variant-numeric: tabular-nums; }
  .an-kpi .s { font-size: 11px; color: var(--fg-muted); margin-top: 2px; }
  .an-section { margin: 26px 0; }
  .an-section h2 { text-transform: none; letter-spacing: 0; font-size: 17px; margin: 0 0 8px; color: var(--fg); }
  .an-note { color: var(--fg-muted); font-size: 12.5px; margin: 6px 0 10px; }
  .an-table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; background: var(--card); }
  .an-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .an-table th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--fg-subtle); padding: 10px 12px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  .an-table td { padding: 9px 12px; border-bottom: 1px solid var(--border); color: var(--fg-body); vertical-align: top; }
  .an-table tr:last-child td { border-bottom: none; }
  .an-table td.num, .an-table th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .an-table .an-empty { color: var(--fg-subtle); text-align: center; padding: 18px 12px; }
  .an-bar { display: inline-block; height: 8px; border-radius: 4px; background: var(--cool); vertical-align: middle; margin-right: 6px; min-width: 2px; }
  .an-kind { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px; background: var(--surface-muted); color: var(--fg-muted); }
  .an-zero { color: var(--hot); font-weight: 600; }
`;

  const analyticsAppPageMap = JSON.stringify(Object.fromEntries(topAppIds.map((id) => [String(id), 1])));
  const analyticsJs = `
      (function(){
        var statusEl = document.getElementById('an-status');
        var emptyEl = document.getElementById('an-empty');
        var APP_PAGES = ${analyticsAppPageMap};
        var days = 30;
        var KIND = { app: '应用', teardown: '拆解文章', tag: '标签', market: '国家市场' };
        function fmt(n){ return (Number(n) || 0).toLocaleString('en-US'); }
        function pct(n){ return (Number(n) || 0).toFixed(1) + '%'; }
        function setText(id, v){ var el = document.getElementById(id); if (el) el.textContent = v; }
        function clear(el){ while (el && el.firstChild) el.removeChild(el.firstChild); }
        function makeTd(text, cls){ var c = document.createElement('td'); if (cls) c.className = cls; c.textContent = text; return c; }
        function emptyRow(tbody, cols, msg){
          clear(tbody);
          var tr = document.createElement('tr');
          var c = document.createElement('td');
          c.colSpan = cols; c.className = 'an-empty'; c.textContent = msg;
          tr.appendChild(c); tbody.appendChild(tr);
        }
        function safeId(v){ return /^[a-z0-9][a-z0-9-]{0,80}$/.test(String(v || '')); }
        function render(data){
          var v = data.views || {};
          var s = data.search || {};
          setText('kpi-views-total', fmt(v.total));
          setText('kpi-views-unique', fmt(v.uniqueVisitors));
          setText('kpi-views-period', fmt(v.period));
          setText('kpi-views-period-unique', fmt(v.periodUnique));
          setText('kpi-views-today', fmt(v.last24h));
          setText('kpi-views-articles', fmt(v.trackedArticles));
          setText('kpi-search-total', fmt(s.total));
          setText('kpi-search-period', fmt(s.period));
          setText('kpi-search-unique', fmt(s.periodUniqueQueries));
          setText('kpi-search-zero', fmt(s.periodZeroResult));
          setText('kpi-search-clicks', fmt(s.clicks));
          setText('kpi-search-ctr', pct(s.ctr));

          var dailyBody = document.getElementById('an-daily');
          var daily = (data.daily || []).slice(-14);
          if (dailyBody) {
            if (!daily.length) emptyRow(dailyBody, 4, '暂无趋势数据');
            else {
              clear(dailyBody);
              var maxViews = 1;
              for (var i = 0; i < daily.length; i++) maxViews = Math.max(maxViews, Number(daily[i].views) || 0);
              for (var j = daily.length - 1; j >= 0; j--) {
                var row = daily[j];
                var tr = document.createElement('tr');
                tr.appendChild(makeTd(String(row.day || '')));
                var vc = document.createElement('td');
                vc.className = 'num';
                var bar = document.createElement('span');
                bar.className = 'an-bar';
                bar.style.width = Math.max(2, Math.round(((Number(row.views) || 0) / maxViews) * 90)) + 'px';
                vc.appendChild(bar);
                vc.appendChild(document.createTextNode(fmt(row.views)));
                tr.appendChild(vc);
                tr.appendChild(makeTd(fmt(row.unique), 'num'));
                tr.appendChild(makeTd(fmt(row.searches), 'num'));
                dailyBody.appendChild(tr);
              }
            }
          }

          var artBody = document.getElementById('an-articles');
          var articles = (data.articles || []).filter(function(a){ return (Number(a.total) || 0) > 0; }).slice(0, 20);
          if (artBody) {
            if (!articles.length) emptyRow(artBody, 6, '暂无文章阅读数据');
            else {
              clear(artBody);
              for (var k = 0; k < articles.length; k++) {
                var a = articles[k];
                var atr = document.createElement('tr');
                atr.appendChild(makeTd(String(k + 1)));
                var nameTd = document.createElement('td');
                if (/^daily-\\d{4}-\\d{2}-\\d{2}$/.test(String(a.slug || ''))) {
                  var dlink = document.createElement('a');
                  dlink.href = '/daily/' + encodeURIComponent(String(a.slug).slice(6)) + '/';
                  dlink.textContent = a.slug;
                  nameTd.appendChild(dlink);
                } else if (safeId(a.slug)) {
                  var link = document.createElement('a');
                  link.href = '/teardown/' + encodeURIComponent(a.slug) + '/';
                  link.textContent = a.slug;
                  nameTd.appendChild(link);
                } else nameTd.textContent = String(a.slug || '');
                atr.appendChild(nameTd);
                atr.appendChild(makeTd(fmt(a.total), 'num'));
                atr.appendChild(makeTd(fmt(a.uniqueVisitors), 'num'));
                atr.appendChild(makeTd(fmt(a.period), 'num'));
                atr.appendChild(makeTd(fmt(a.today), 'num'));
                artBody.appendChild(atr);
              }
            }
          }

          var qBody = document.getElementById('an-queries');
          var queries = (s.topQueries || []).slice(0, 20);
          if (qBody) {
            if (!queries.length) emptyRow(qBody, 6, '暂无搜索关键词数据');
            else {
              clear(qBody);
              for (var m = 0; m < queries.length; m++) {
                var q = queries[m];
                var qtr = document.createElement('tr');
                qtr.appendChild(makeTd(String(m + 1)));
                qtr.appendChild(makeTd(String(q.normalized || q.query || '')));
                qtr.appendChild(makeTd(fmt(q.count), 'num'));
                qtr.appendChild(makeTd(fmt(q.zeroCount), Number(q.zeroCount) > 0 ? 'num an-zero' : 'num'));
                qtr.appendChild(makeTd(fmt(q.clicks), 'num'));
                qtr.appendChild(makeTd(pct(q.ctr), 'num'));
                qBody.appendChild(qtr);
              }
            }
          }

          var zBody = document.getElementById('an-zero');
          var zeros = (s.zeroQueries || []).slice(0, 15);
          if (zBody) {
            if (!zeros.length) emptyRow(zBody, 3, '暂无零结果搜索词');
            else {
              clear(zBody);
              for (var n = 0; n < zeros.length; n++) {
                var z = zeros[n];
                var ztr = document.createElement('tr');
                ztr.appendChild(makeTd(String(n + 1)));
                ztr.appendChild(makeTd(String(z.normalized || z.query || '')));
                ztr.appendChild(makeTd(fmt(z.count), 'num'));
                zBody.appendChild(ztr);
              }
            }
          }

          var cBody = document.getElementById('an-clicks');
          var clicks = (s.topClicks || []).slice(0, 15);
          if (cBody) {
            if (!clicks.length) emptyRow(cBody, 3, '暂无搜索点击数据');
            else {
              clear(cBody);
              for (var p = 0; p < clicks.length; p++) {
                var c = clicks[p];
                var ctr = document.createElement('tr');
                var kindTd = document.createElement('td');
                var kindBadge = document.createElement('span');
                kindBadge.className = 'an-kind';
                kindBadge.textContent = KIND[c.kind] || String(c.kind || '');
                kindTd.appendChild(kindBadge);
                ctr.appendChild(kindTd);
                var targetTd = document.createElement('td');
                var targetId = String(c.id || '');
                var href = '';
                var externalHref = '';
                if (c.kind === 'teardown' && /^daily-\\d{4}-\\d{2}-\\d{2}$/.test(targetId)) href = '/daily/' + encodeURIComponent(targetId.slice(6)) + '/';
                else if (c.kind === 'teardown' && safeId(targetId)) href = '/teardown/' + encodeURIComponent(targetId) + '/';
                else if (c.kind === 'app' && /^[0-9]{4,15}$/.test(targetId)) {
                  if (APP_PAGES[targetId]) href = '/app/' + targetId + '/';
                  else externalHref = 'https://apps.apple.com/app/id' + targetId;
                }
                else if (c.kind === 'tag' && safeId(targetId)) href = '/search?tag=' + encodeURIComponent(targetId);
                else if (c.kind === 'market' && /^[a-z]{2}$/.test(targetId)) href = '/rankings/' + targetId + '/';
                if (href || externalHref) {
                  var tlink = document.createElement('a');
                  tlink.href = href || externalHref;
                  if (externalHref) { tlink.target = '_blank'; tlink.rel = 'noopener noreferrer'; }
                  tlink.textContent = targetId;
                  targetTd.appendChild(tlink);
                } else targetTd.textContent = targetId;
                ctr.appendChild(targetTd);
                ctr.appendChild(makeTd(fmt(c.count), 'num'));
                cBody.appendChild(ctr);
              }
            }
          }
        }
        function load(){
          if (statusEl) statusEl.textContent = '加载中…';
          fetch('/api/analytics/overview?days=' + days, { credentials: 'omit' })
            .then(function(r){ return r.ok ? r.json() : null; })
            .then(function(d){
              if (!d || !d.ok) { if (statusEl) statusEl.textContent = '暂无统计数据或接口暂不可用'; return; }
              render(d);
              var rangeText = d.range ? '（' + d.range.start + ' ~ ' + d.range.end + '）' : '';
              if (statusEl) statusEl.textContent = '统计窗口：近 ' + days + ' 天' + rangeText;
              var empty = (Number(d.views && d.views.total) || 0) === 0 && (Number(d.search && d.search.total) || 0) === 0;
              if (emptyEl) emptyEl.hidden = !empty;
            })
            .catch(function(){ if (statusEl) statusEl.textContent = '加载失败，请稍后重试'; });
        }
        var buttons = document.querySelectorAll('.an-range');
        for (var i = 0; i < buttons.length; i++) {
          buttons[i].addEventListener('click', function(){
            var next = Number(this.getAttribute('data-days')) || 30;
            if (next === days) return;
            days = next;
            for (var j = 0; j < buttons.length; j++) buttons[j].classList.toggle('is-active', buttons[j] === this);
            load();
          });
        }
        load();
      })();
`;

  const kpiCards = [
    ['总阅读量', 'kpi-views-total', '全部拆解文章累计'],
    ['独立访客', 'kpi-views-unique', '全站去重访客数（哈希）'],
    ['窗口内阅读', 'kpi-views-period', '窗口内独立访客 <span id="kpi-views-period-unique">—</span>'],
    ['今日阅读', 'kpi-views-today', '近 24 小时'],
    ['追踪文章数', 'kpi-views-articles', '已有阅读记录的文章'],
    ['全站搜索累计', 'kpi-search-total', '所有时间'],
    ['窗口内搜索', 'kpi-search-period', '独立搜索词 <span id="kpi-search-unique">—</span>'],
    ['零结果搜索', 'kpi-search-zero', '窗口内无结果查询次数'],
    ['搜索点击', 'kpi-search-clicks', '窗口内结果点击次数'],
    ['搜索点击率', 'kpi-search-ctr', '点击 / 搜索次数'],
  ]
    .map(
      ([label, id, sub]) =>
        `        <div class="an-kpi"><div class="k">${label}</div><div class="v" id="${id}">—</div><div class="s">${sub}</div></div>`,
    )
    .join('\n');

  const html = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'zh-CN' })}
    <style>${analyticsCss}</style>
      <h1>阅读量与搜索关键词分析</h1>
      <p class="subtitle">拆解文章与每日榜单日报阅读量排行、每日趋势，以及全站搜索关键词 · 零结果词 · 点击率。自有阅读与搜索遥测采用匿名哈希聚合（不存原始 IP / UA，不设第一方跟踪 Cookie）；站点容器另通过 GTM（<code>GTM-5WTTQ959</code>）统计基础访问。</p>
      <p class="meta-line">数据快照：${escapeHtml(dataDate)} · 统计口径：UTC 自然日 · <a href="/teardown/">全部拆解</a> · <a href="/search">全站搜索</a> · <a href="/about/">隐私说明</a></p>
      <div class="an-toolbar" role="group" aria-label="统计窗口">
        <span>统计窗口：</span>
        <button type="button" class="an-range" data-days="7">近 7 天</button>
        <button type="button" class="an-range is-active" data-days="30">近 30 天</button>
        <button type="button" class="an-range" data-days="90">近 90 天</button>
        <span class="an-status" id="an-status" role="status">加载中…</span>
      </div>
      <noscript><p class="an-note">此看板依赖 JavaScript 读取聚合统计接口；未启用 JS 时仍可浏览 <a href="/teardown/">深度拆解</a> 与 <a href="/search">全站搜索</a>。</p></noscript>
      <div class="an-kpis" id="an-kpis">
${kpiCards}
      </div>
      <p class="an-note" id="an-empty" hidden>暂无统计数据。上线后产生的匿名阅读与搜索会在数分钟内出现在这里。</p>
      <section class="an-section">
        <h2>每日阅读与搜索趋势（近 14 天）</h2>
        <div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>日期 (UTC)</th><th class="num">阅读量</th><th class="num">独立访客</th><th class="num">搜索次数</th></tr></thead>
          <tbody id="an-daily"><tr><td colspan="4" class="an-empty">加载中…</td></tr></tbody>
        </table></div>
      </section>
      <section class="an-section">
        <h2>拆解文章阅读排行（Top 20）</h2>
        <p class="an-note">按累计阅读量排序；每篇文章页的阅读数由匿名浏览上报，同一浏览器会话内重复刷新不会重复计数。</p>
        <div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>#</th><th>文章 slug</th><th class="num">总阅读</th><th class="num">独立访客</th><th class="num">窗口内</th><th class="num">今日</th></tr></thead>
          <tbody id="an-articles"><tr><td colspan="6" class="an-empty">加载中…</td></tr></tbody>
        </table></div>
      </section>
      <section class="an-section">
        <h2>搜索关键词 Top 20</h2>
        <p class="an-note">按归一化后的查询词聚合（小写、折叠空白；邮箱与长数字已脱敏为 #email / #digits；最长 64 字符）。</p>
        <div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>#</th><th>关键词</th><th class="num">搜索次数</th><th class="num">零结果</th><th class="num">点击</th><th class="num">点击率</th></tr></thead>
          <tbody id="an-queries"><tr><td colspan="6" class="an-empty">加载中…</td></tr></tbody>
        </table></div>
      </section>
      <section class="an-section">
        <h2>零结果搜索词（选题线索）</h2>
        <p class="an-note">这些查询未命中任何应用、标签或拆解文章，可直接作为下一批深度拆解的选题参考。</p>
        <div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>#</th><th>关键词</th><th class="num">次数</th></tr></thead>
          <tbody id="an-zero"><tr><td colspan="3" class="an-empty">加载中…</td></tr></tbody>
        </table></div>
      </section>
      <section class="an-section">
        <h2>搜索后最常点击的目标</h2>
        <div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>类型</th><th>目标</th><th class="num">点击次数</th></tr></thead>
          <tbody id="an-clicks"><tr><td colspan="3" class="an-empty">加载中…</td></tr></tbody>
        </table></div>
      </section>
      <script>${analyticsJs}</script>
${pageFooter(dataDate, marketLinks)}`;
  fs.mkdirSync(path.join(DIST_DIR, 'analytics'), { recursive: true });
  fs.writeFileSync(path.join(DIST_DIR, 'analytics', 'index.html'), html, 'utf8');
  console.log('build-static: wrote dist/analytics/index.html');
}


// ---------------------------------------------------------------------------
// RANKINGS: per-country Top-500 paid chart + 14 category Top-500 charts
// Data: public/data/rankings/<cc>.json (built by scripts/build-rankings.mjs)
// ---------------------------------------------------------------------------

const RANKINGS_DATA_DIR = path.resolve('public/data/rankings');
const RANKINGS_GENRES = [
  { id: '6007', slug: 'productivity', name: 'Productivity', zh: '效率' },
  { id: '6002', slug: 'utilities', name: 'Utilities', zh: '实用工具' },
  { id: '6008', slug: 'photo-video', name: 'Photo & Video', zh: '摄影与录像' },
  { id: '6013', slug: 'health-fitness', name: 'Health & Fitness', zh: '健康健美' },
  { id: '6000', slug: 'business', name: 'Business', zh: '商务' },
  { id: '6015', slug: 'finance', name: 'Finance', zh: '财务' },
  { id: '6011', slug: 'music', name: 'Music', zh: '音乐' },
  { id: '6017', slug: 'education', name: 'Education', zh: '教育' },
  { id: '6014', slug: 'games', name: 'Games', zh: '游戏' },
  { id: '6016', slug: 'entertainment', name: 'Entertainment', zh: '娱乐' },
  { id: '6012', slug: 'lifestyle', name: 'Lifestyle', zh: '生活' },
  { id: '6018', slug: 'books', name: 'Books', zh: '图书' },
  { id: '6005', slug: 'social-networking', name: 'Social Networking', zh: '社交' },
  { id: '6001', slug: 'weather', name: 'Weather', zh: '天气' },
];
const RANKINGS_GENRE_BY_ID = new Map(RANKINGS_GENRES.map((g) => [g.id, g]));
const EXTRA_RANKINGS_GENRE_NAMES = {
  '6003': 'Travel',
  '6004': 'Sports',
  '6006': 'Reference',
  '6009': 'News',
  '6010': 'Navigation',
  '6020': 'Medical',
  '6021': 'Magazines & Newspapers',
  '6023': 'Food & Drink',
  '6024': 'Shopping',
  '6026': 'Developer Tools',
  '6027': 'Graphics & Design',
};

let rankingsManifest = null;
try {
  const mp = path.join(RANKINGS_DATA_DIR, 'index.json');
  if (fs.existsSync(mp)) rankingsManifest = JSON.parse(fs.readFileSync(mp, 'utf8'));
} catch (err) {
  console.warn('build-static: failed to read rankings manifest', err && err.message);
}
const rankingsUrls = [];
let rankingsOverallWritten = 0;
let rankingsCategoryWritten = 0;

function rkNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function rkAppMeta(id) {
  const app = apps[id];
  if (app) {
    return {
      name: app.name || `App ${id}`,
      developer: app.developer || '',
      genreId: String(app.genreId || ''),
      genreName: String(app.genreName || ''),
      rating: app.rating,
      ratingCount: app.ratingCount,
    };
  }
  return { name: `App ${id}`, developer: '', genreId: '', genreName: '', rating: 0, ratingCount: 0 };
}

const RK_APP_PAGE_IDS = new Set(topAppIds.map((id) => String(id)));

function rkNameHtml(id, app) {
  const nm = escapeHtml(app.name);
  const inner = RK_APP_PAGE_IDS.has(String(id)) ? '<a href="/app/' + escapeHtml(String(id)) + '/">' + nm + '</a>' : nm;
  return inner + (app.developer ? '<i>' + escapeHtml(app.developer) + '</i>' : '');
}

function rkRatingHtml(app) {
  if (!app.rating || !app.ratingCount) return '—';
  return Number(app.rating).toFixed(1) + '★ ' + rkNum(app.ratingCount).replace(/,/g, '');
}

function rkDeltaHtml(d, isEst) {
  if (d === 'new') return '<span class=n>NEW</span>';
  if (typeof d === 'number') {
    if (d > 0) return '<span class=u>▲' + d + '</span>';
    if (d < 0) return '<span class=d>▼' + Math.abs(d) + '</span>';
    return '<span class=f>0</span>';
  }
  return '<span class=f>—</span>';
}

function rkPriceHtml(p, usd, isEst, cur) {
  const local = escapeHtml(String(p || ''));
  let out = local;
  if (usd > 0) {
    const usdNum = Number(usd);
    const sameUsd = cur === 'USD' && local.replace(/\s/g, '') === '$' + usdNum.toFixed(2);
    if (!sameUsd) out += ' <span class=f>≈$' + usdNum.toFixed(2) + '</span>';
  }
  if (isEst) out += ' <span class=e title="Estimated placement">≈</span>';
  return out;
}

function rkTableHtml(rows, { showGenre = true, cur = 'USD' } = {}) {
  const head = '<tr><th>#</th><th>App</th>' + (showGenre ? '<th>Genre</th>' : '') + '<th>Price</th><th>Rating</th><th>Δ</th></tr>';
  let body = '';
  for (const row of rows) {
    const [r, id, p, usd, d, e] = row;
    const app = rkAppMeta(String(id));
    const isEst = Number(e) > 0;
    let gc = '';
    if (showGenre) {
      const gm = RANKINGS_GENRE_BY_ID.get(app.genreId);
      const fallbackGenre = app.genreName || EXTRA_RANKINGS_GENRE_NAMES[app.genreId] || app.genreId;
      gc = '<td>' + (gm ? '<a href="/category/' + gm.slug + '/">' + escapeHtml(gm.name) + '</a>' : fallbackGenre ? escapeHtml(fallbackGenre) : '—') + '</td>';
    }
    body += '<tr><td>' + r + (isEst ? '<i>≈</i>' : '') + '</td><td>' + rkNameHtml(id, app) + '</td>' + gc +
      '<td>' + rkPriceHtml(p, usd, isEst, cur) + '</td><td>' + rkRatingHtml(app) + '</td><td>' + rkDeltaHtml(d, isEst) + '</td></tr>';
  }
  return '<div class=rk-table-wrap><table class=rk-table>' + head + body + '</table></div>';
}

function rkMethodBox(officialCount, estCount, extraNote = '') {
  return `<div class="rk-box"><h2>数据口径 / Methodology</h2>
<p><b>Official head:</b> ranks 1–${officialCount} are exact positions from Apple's public App Store paid-chart RSS feeds for this storefront (snapshot ${escapeHtml(dataDate)}). <b>Estimated tail:</b> the remaining ${rkNum(estCount)} positions (marked ≈) are calibrated placements — Apple's public feeds stop at ~100 rows, so the tail is estimated from same-genre apps' overall rank in this country's paid Top 500 plus their chart positions in the other 39 storefronts. Treat ≈ rows as directional, not official ranks.</p>
${extraNote ? `<p>${extraNote}</p>` : ''}
<p>Δ = rank change vs the previous daily snapshot (▲ up, ▼ down, NEW = newly charted, — = no baseline). Prices are local-currency list prices with approximate USD conversions; ratings come from the iTunes Lookup storefront metadata.</p></div>`;
}

if (rankingsManifest) {
  // ---- /rankings/ hub -----------------------------------------------------
  {
    const canonicalPath = '/rankings/';
    const title = `Top 500 Paid iPhone Apps by Country + 14 Category Charts · PaidAppHunt`;
    const description = `Full Top 500 paid App Store charts for 40 countries and 14 paid categories (280k+ ranked rows, daily rank deltas): ${dataDate} snapshot. Every country page lists 500 apps; every category page lists up to 500 apps with exact-head + estimated-tail provenance.`;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: `${SITE_URL}${canonicalPath}`,
      isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
      about: {
        '@type': 'Dataset',
        name: `PaidAppHunt App Store paid rankings ${dataDate}`,
        description: `${rankingsManifest.totalRows} ranked rows across 40 storefronts`,
        url: `${SITE_URL}${canonicalPath}`,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        temporalCoverage: dataDate,
        spatialCoverage: '40 Apple App Store storefronts',
        isAccessibleForFree: true,
        creator: { '@type': 'Organization', name: 'PaidAppHunt', url: SITE_URL },
        distribution: [
          { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/data/rankings/index.json` },
        ],
        variableMeasured: ['rank', 'price', 'rating', 'rank delta'],
      },
    };
    const cards = rankingsManifest.marketList
      .map((mk) => {
        const cc = mk.code;
        const overall = mk.charts['paid:all'] || { total: 0 };
        return `<div class="rk-card"><a class="cc" href="/rankings/${cc}/">${escapeHtml(mk.zh)} / ${escapeHtml(mk.en)} · Top 500</a>
        <div class="top">${rkNum(overall.official)} exact + ${rkNum((overall.total || 0) - (overall.official || 0))} est. rows · ${rkNum(overall.total)} total</div>
        <div class="links">${RANKINGS_GENRES.slice(0, 6).map((g) => `<a href="/rankings/${cc}/<${g.slug}>/`.replace('<' + g.slug + '>', g.slug) + `">${escapeHtml(g.name)}</a>`).join('')} <a href="/rankings/${cc}/">All 14 →</a></div></div>`;
      })
      .join('\n      ');

    const html = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'en' })}
    <h1>Top 500 Paid App Rankings · 40 Countries × 14 Categories</h1>
    <p class="subtitle">Every country's full paid Top 500 chart and every paid category Top 500 — daily rank changes, local prices, ratings and provenance labels. Snapshot ${escapeHtml(dataDate)}.</p>
    <div class="rk-stat-grid">
      <div class="rk-stat"><b>${rankingsManifest.markets}</b><span>Storefronts</span></div>
      <div class="rk-stat"><b>${RANKINGS_GENRES.length}</b><span>Paid categories</span></div>
      <div class="rk-stat"><b>${rkNum(rankingsManifest.totalRows)}</b><span>Ranked rows (500 / chart)</span></div>
      <div class="rk-stat"><b>${rkNum(rankingsManifest.officialRows)}</b><span>Exact Apple RSS head rows</span></div>
    </div>
    <div class="rk-box"><h2>使用说明 / How to read</h2>
      <p>每个国家页展示该国「付费总榜 Top 500」；每个分类页展示该国 14 个付费分类之一的 Top 500（如美国图书、日本游戏、德国效率）。Apple 公开 RSS 仅返回约 100 行，因此第 1–N 行为官方精确名次，其余以 ≈ 标注为「校准推演位次」——依据同分类 App 在该国付费总榜中的位置与其余 39 国分类榜表现估算，仅供方向性参考。天气与社交两类付费应用库总量不足 500（已全部列出并标注 bounded）。</p>
      <p>每日数据快照由 40 国 RSS 抓取 + iTunes Lookup 元数据补全；每日榜单解读见 <a href="/daily/">每日榜单报告</a>，分类跨国汇总见 <a href="/category/">分类榜单</a>。</p>
    </div>
    <h2>选择国家/地区 · Choose a storefront</h2>
    <div class="rk-cards">
      ${cards}
    </div>
${pageFooter(dataDate, marketLinks)}`;

    fs.mkdirSync(path.join(DIST_DIR, 'rankings'), { recursive: true });
    fs.writeFileSync(path.join(DIST_DIR, 'rankings', 'index.html'), html, 'utf8');
    rankingsUrls.push({ path: canonicalPath, priority: '0.9', changefreq: 'daily', lastmod: dataDate });
  }

  // ---- /rankings/<cc>/ and /rankings/<cc>/<genre>/ -------------------------
  for (const mk of rankingsManifest.marketList) {
    const cc = mk.code;
    const file = path.join(RANKINGS_DATA_DIR, `${cc}.json`);
    if (!fs.existsSync(file)) continue;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      console.warn(`build-static: rankings data unreadable for ${cc}`);
      continue;
    }
    const overall = data.charts['paid:all'];
    if (!overall || !Array.isArray(overall.rows)) continue;

    const outDir = path.join(DIST_DIR, 'rankings', cc);
    fs.mkdirSync(outDir, { recursive: true });

    // overall page
    {
      const canonicalPath = `/rankings/${cc}/`;
      const rows = overall.rows;
      const official = Number(overall.official) || 0;
      const estCount = Math.max(0, rows.length - official);
      const top1 = rkAppMeta(String(rows[0][1]));
      const newCount = rows.filter((r) => r[4] === 'new').length;
      const risers = rows
        .filter((r) => typeof r[4] === 'number' && r[4] > 0)
        .sort((a, b) => b[4] - a[4])
        .slice(0, 5);
      const avgUsd = rows.reduce((s, r) => s + (Number(r[3]) || 0), 0) / Math.max(1, rows.length);
      const top10 = rows.slice(0, 10).map((r, i) => `${i + 1}. ${rkAppMeta(String(r[1])).name}`).join(' · ');
      const title = `${data.en} Top 500 Paid iPhone Apps (${dataDate}) · Full Chart · PaidAppHunt`;
      const description = clampText(
        `The complete Top 500 paid App Store chart for ${data.en} on ${dataDate}: #1 ${top1.name}, ${rkNum(rows.length)} ranked apps, ${newCount} new entries, average price ≈$${avgUsd.toFixed(2)}. Exact ranks 1–${official} + calibrated estimated tail. Daily deltas, local prices and ratings.`,
        158,
      );
      const genreChips = RANKINGS_GENRES.map((g) => {
        const has = data.charts[`paid:${g.id}`] && data.charts[`paid:${g.id}`].rows.length > 0;
        return has ? `<a class="rk-chip" href="/rankings/${cc}/${g.slug}/">${escapeHtml(g.name)} Top 500</a>` : '';
      }).join('');
      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'PaidAppHunt', item: `${SITE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Top 500 Rankings', item: `${SITE_URL}/rankings/` },
              { '@type': 'ListItem', position: 3, name: `${data.en} Top 500 Paid Apps`, item: `${SITE_URL}${canonicalPath}` },
            ],
          },
          {
            '@type': 'ItemList',
            name: `${data.en} Top 500 Paid iPhone Apps`,
            numberOfItems: rows.length,
            itemListOrder: 'https://schema.org/ItemListOrderAscending',
            itemListElement: rows.slice(0, 20).map((r) => {
              const rid = String(r[1]);
              return {
                '@type': 'ListItem',
                position: Number(r[0]),
                name: rkAppMeta(rid).name,
                url: RK_APP_PAGE_IDS.has(rid) ? `${SITE_URL}/app/${rid}/` : apps[rid]?.storeUrl || appStoreLink(rid),
              };
            }),
          },
          {
            '@type': 'Dataset',
            name: `PaidAppHunt ${data.en} paid Top 500 (${dataDate})`,
            description: `Ranked rows with local price, approximate USD, rating, day-over-day rank delta; ranks 1–${official} exact, ${estCount} estimated tail rows flagged.`,
            url: `${SITE_URL}${canonicalPath}`,
            license: 'https://creativecommons.org/licenses/by/4.0/',
            temporalCoverage: dataDate,
            spatialCoverage: data.en,
            isAccessibleForFree: true,
            creator: { '@type': 'Organization', name: 'PaidAppHunt', url: SITE_URL },
            distribution: [
              { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/data/rankings/${cc}.json` },
            ],
          },
        ],
      };

      const html = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'en' })}
    <div class="rk-crumb"><a href="/rankings/">Top 500 Rankings</a> / ${escapeHtml(data.en)}</div>
    <h1>${escapeHtml(data.en)} · Top 500 Paid iPhone Apps</h1>
    <p class="subtitle">Data snapshot ${escapeHtml(dataDate)} · ${rkNum(rows.length)} ranked rows (${rkNum(official)} exact Apple RSS head + ${rkNum(estCount)} estimated ≈) · currency ${escapeHtml(data.cur || 'USD')} · Avg price ≈$${avgUsd.toFixed(2)} · ${rkNum(newCount)} new entries today.</p>
    <p><b>Top 10:</b> ${escapeHtml(top10)}.</p>
    <div class="rk-chips"><a class="rk-chip active" href="/rankings/${cc}/">Overall Top 500</a>${genreChips}</div>
    <div class="rk-box"><h2>今日速览 / ${escapeHtml(data.en)} snapshot</h2>
      <p><b>#1:</b> ${RK_APP_PAGE_IDS.has(String(rows[0][1])) ? `<a href="/app/${String(rows[0][1])}/">${escapeHtml(top1.name)}</a>` : `<a href="${escapeHtml(apps[String(rows[0][1])]?.storeUrl || appStoreLink(String(rows[0][1])))}" target="_blank" rel="noopener nofollow">${escapeHtml(top1.name)}</a>`} (${escapeHtml(top1.developer || '—')}) — ${escapeHtml(String(rows[0][2] || ''))}${Number(rows[0][3]) > 0 ? ` ≈$${Number(rows[0][3]).toFixed(2)}` : ''}. <b>New entries:</b> ${rkNum(newCount)} apps entered the paid Top 500 vs the previous snapshot.</p>
      ${risers.length ? `<p><b>Top risers:</b> ${risers.map((r) => `${escapeHtml(rkAppMeta(String(r[1])).name)} (${r[0]}, ▲${r[4]})`).join(' · ')}.</p>` : ''}
      <p>Browse the <a href="/rankings/">40-country rankings hub</a>, the <a href="/category/">14 category hubs</a>, or today's <a href="/daily/">daily ranking report</a>.</p>
    </div>
    <h2>Full ranking · 1–${rkNum(rows.length)}</h2>
    ${rkTableHtml(rows, { showGenre: true, cur: data.cur })}
${rkMethodBox(official, estCount)}
    <p class="meta-line">Live search &amp; 3D globe: <a href="/?market=${cc}">open ${escapeHtml(data.en)} in the interactive app →</a></p>
${pageFooter(dataDate, marketLinks)}`;

      fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
      rankingsOverallWritten += 1;
      rankingsUrls.push({ path: canonicalPath, priority: '0.8', changefreq: 'daily', lastmod: dataDate });
    }

    // category pages
    for (const g of RANKINGS_GENRES) {
      const chart = data.charts[`paid:${g.id}`];
      if (!chart || !Array.isArray(chart.rows) || chart.rows.length === 0) continue;
      const rows = chart.rows;
      const official = Number(chart.official) || 0;
      const estCount = Math.max(0, rows.length - official);
      const bounded = Boolean(chart.bounded) || rows.length < 500;
      const canonicalPath = `/rankings/${cc}/${g.slug}/`;
      const title = `Top ${rkNum(rows.length)} Paid ${g.name} Apps in ${data.en} (${dataDate}) · PaidAppHunt`;
      const description = clampText(
        `${data.en} paid ${g.name} chart for ${dataDate}: #1 ${rkAppMeta(String(rows[0][1])).name}; ${rkNum(rows.length)} ranked ${g.name.toLowerCase()} apps with local prices, USD estimates, ratings and daily rank deltas. Exact ranks 1–${official} + calibrated tail.`,
        158,
      );
      const top3 = rows.slice(0, 3).map((r, i) => `#${i + 1} ${rkAppMeta(String(r[1])).name} (${String(r[2] || '')})`).join(' · ');
      const genreChips = RANKINGS_GENRES.map((gg) => {
        const has = data.charts[`paid:${gg.id}`] && data.charts[`paid:${gg.id}`].rows.length > 0;
        return has ? `<a class="rk-chip${gg.id === g.id ? ' active' : ''}" href="/rankings/${cc}/${gg.slug}/">${escapeHtml(gg.name)}</a>` : '';
      }).join('');
      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'PaidAppHunt', item: `${SITE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Top 500 Rankings', item: `${SITE_URL}/rankings/` },
              { '@type': 'ListItem', position: 3, name: `${data.en} Top 500`, item: `${SITE_URL}/rankings/${cc}/` },
              { '@type': 'ListItem', position: 4, name: `${g.name} Top 500`, item: `${SITE_URL}${canonicalPath}` },
            ],
          },
          {
            '@type': 'ItemList',
            name: `${data.en} Top ${rows.length} Paid ${g.name} Apps`,
            numberOfItems: rows.length,
            itemListOrder: 'https://schema.org/ItemListOrderAscending',
            itemListElement: rows.slice(0, 20).map((r) => {
              const rid = String(r[1]);
              return {
                '@type': 'ListItem',
                position: Number(r[0]),
                name: rkAppMeta(rid).name,
                url: RK_APP_PAGE_IDS.has(rid) ? `${SITE_URL}/app/${rid}/` : apps[rid]?.storeUrl || appStoreLink(rid),
              };
            }),
          },
          {
            '@type': 'Dataset',
            name: `PaidAppHunt ${data.en} ${g.name} paid chart (${dataDate})`,
            description: `${rows.length} ranked rows; ranks 1–${official} exact Apple RSS, ${estCount} estimated tail rows flagged; ${bounded ? 'bounded by tracked paid-app universe.' : 'full Top 500.'}`,
            url: `${SITE_URL}${canonicalPath}`,
            license: 'https://creativecommons.org/licenses/by/4.0/',
            temporalCoverage: dataDate,
            spatialCoverage: data.en,
            isAccessibleForFree: true,
            creator: { '@type': 'Organization', name: 'PaidAppHunt', url: SITE_URL },
            distribution: [
              { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/data/rankings/${cc}.json` },
            ],
          },
        ],
      };

      const html = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'en' })}
    <div class="rk-crumb"><a href="/rankings/">Top 500 Rankings</a> / <a href="/rankings/${cc}/">${escapeHtml(data.en)}</a> / ${escapeHtml(g.name)}</div>
    <h1>${escapeHtml(data.en)} · Top ${rkNum(rows.length)} Paid ${escapeHtml(g.name)} Apps</h1>
    <p class="subtitle">Data snapshot ${escapeHtml(dataDate)} · ${rkNum(rows.length)} ranked rows (${rkNum(official)} exact + ${rkNum(estCount)} estimated ≈) · category: ${escapeHtml(g.name)} (${g.id}).</p>
    <p><b>Top 3:</b> ${escapeHtml(top3)}.</p>
    ${bounded ? `<p class="rk-bounded">本页列出的是已追踪付费应用库中该分类的全部 ${rkNum(rows.length)} 款应用（品类付费总量不足 500，无法凑满 500 行；已全部按可核实信号排序）。</p>` : ''}
    <div class="rk-chips"><a class="rk-chip" href="/rankings/${cc}/">Overall Top 500</a>${genreChips}</div>
    <h2>${escapeHtml(g.name)} ranking · 1–${rkNum(rows.length)}</h2>
    ${rkTableHtml(rows, { showGenre: false, cur: data.cur })}
${rkMethodBox(official, estCount, bounded ? `本分类在已追踪的付费应用库中共 ${rows.length} 款，已达品类上限（bounded）。` : '')}
    <p class="meta-line">Also see: <a href="/category/${g.slug}/">${escapeHtml(g.name)} cross-country hub</a> · <a href="/rankings/${cc}/">${escapeHtml(data.en)} overall Top 500</a> · <a href="/daily/">daily ranking report</a></p>
${pageFooter(dataDate, marketLinks)}`;

      const gDir = path.join(outDir, g.slug);
      fs.mkdirSync(gDir, { recursive: true });
      fs.writeFileSync(path.join(gDir, 'index.html'), html, 'utf8');
      rankingsCategoryWritten += 1;
      rankingsUrls.push({ path: canonicalPath, priority: '0.6', changefreq: 'daily', lastmod: dataDate });
    }
  }
  console.log(
    `build-static appendix: wrote ${rankingsOverallWritten} country Top-500 pages + ${rankingsCategoryWritten} category Top-500 pages + rankings hub`,
  );
}

// ---------------------------------------------------------------------------
// Daily ranking reports: /daily/ hub + /daily/<date>/
// Source markdown: content/daily/<date>.md (scripts/build-daily-report.mjs)
// ---------------------------------------------------------------------------
const DAILY_CONTENT_DIR = path.resolve('content/daily');
const dailyReports = [];
if (fs.existsSync(DAILY_CONTENT_DIR)) {
  const dailyFiles = fs
    .readdirSync(DAILY_CONTENT_DIR)
    .filter((f) => /\.md$/i.test(f))
    .sort()
    .reverse();
  for (const file of dailyFiles) {
    const raw = fs.readFileSync(path.join(DAILY_CONTENT_DIR, file), 'utf8');
    const parsed = parseMarkdownFrontMatter(raw);
    const fm = parsed.data || {};
    const date = String(fm.date || file.replace(/\.md$/i, ''));
    const rawBody = parsed.body || '';
    const rendered = renderMarkdownBody(rawBody);
    const { html: bodyHtml, toc: dailyToc } = addHeadingIdsAndToc(rendered);
    const title = String(fm.title || `${date} 全球付费 App 榜单日报`);
    dailyReports.push({
      date,
      dataDate: String(fm.data_date || date),
      prevDate: String(fm.prev_date || ''),
      title,
      summary: String(fm.summary || ''),
      wordCount: Number(fm.word_count) || rawBody.replace(/\s+/g, '').length,
      markets: Number(fm.markets) || 40,
      rows: Number(fm.rows) || 0,
      rawBody,
      bodyHtml,
      toc: dailyToc,
    });
  }
}
const dailyUrls = [];
let dailyPagesWritten = 0;
if (dailyReports.length > 0) {
  const latestDataDate = dailyReports[0].dataDate || dataDate;
  dailyReports.forEach((doc, idx) => {
    const canonicalPath = `/daily/${doc.date}/`;
    const title = clampText(`${doc.title} · PaidAppHunt`, 100);
    const description = clampText(
      doc.summary ||
        `${doc.date} 全球付费 App 榜单日报：40 个国家/地区 Top 500 付费榜的名次异动、上升榜、新上榜、分类轮动与下一交易日推演。`,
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
      articleSection: '每日全球付费 App 榜单日报',
      author: { '@type': 'Organization', name: 'PaidAppHunt 数据组', url: `${SITE_URL}/` },
      publisher: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
      mainEntityOfPage: `${SITE_URL}${canonicalPath}`,
      image: `${SITE_URL}/og-image.png`,
      about: {
        '@type': 'Dataset',
        name: 'PaidAppHunt 40-country Apple App Store Top Paid 500 daily rankings',
        description:
          'Daily Top 500 paid-app rankings for 40 Apple App Store storefronts plus 14 category charts, combining exact official RSS heads with calibrated estimated tails.',
        url: `${SITE_URL}${canonicalPath}`,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        temporalCoverage: doc.dataDate,
        spatialCoverage: '40 Apple App Store storefronts',
        isAccessibleForFree: true,
        creator: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        distribution: [
          { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/data/rankings/index.json` },
        ],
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
            { '@type': 'ListItem', position: 2, name: '每日榜单日报', item: `${SITE_URL}/daily/` },
            { '@type': 'ListItem', position: 3, name: doc.title, item: `${SITE_URL}${canonicalPath}` },
          ],
        },
        {
          '@type': 'Dataset',
          name: `PaidAppHunt Top 500 paid rankings snapshot ${doc.dataDate}`,
          description: `40 storefronts × (Top Paid 500 + 14 category Top 500) daily rankings snapshot dated ${doc.dataDate}.`,
          url: `${SITE_URL}${canonicalPath}`,
          license: 'https://creativecommons.org/licenses/by/4.0/',
          temporalCoverage: doc.dataDate,
          spatialCoverage: '40 Apple App Store storefronts',
          isAccessibleForFree: true,
          creator: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
          distribution: [
            {
              '@type': 'DataDownload',
              encodingFormat: 'application/json',
              contentUrl: `${SITE_URL}/data/rankings/index.json`,
            },
          ],
        },
      ],
    };
    const viewSlug = `daily-${doc.date}`;
    const newer = idx > 0 ? dailyReports[idx - 1] : null;
    const older = idx + 1 < dailyReports.length ? dailyReports[idx + 1] : null;
    const navLinks = [
      newer ? `<li><a href="/daily/${newer.date}/">← 更新一期：${escapeHtml(newer.date)} 日报</a></li>` : '',
      older ? `<li><a href="/daily/${older.date}/">更早一期：${escapeHtml(older.date)} 日报 →</a></li>` : '',
      `<li><a href="/daily/">全部榜单日报</a></li>`,
      `<li><a href="/rankings/">40 国 × 14 分类 Top 500 榜单总览</a></li>`,
      `<li><a href="/teardown/">付费 App 深度拆解</a></li>`,
    ]
      .filter(Boolean)
      .join('\n          ');
    const viewScriptHtml = `      <script>
      (function(){
        var slug = ${JSON.stringify(viewSlug)};
        var nodes = document.querySelectorAll('[data-view-slug="' + slug + '"]');
        if (!nodes.length) return;
        function fmt(n){ try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); } }
        function render(d){
          if (!d || !d.ok) return;
          var text = '阅读 ' + fmt(Number(d.total) || 0) + (Number(d.today) > 0 ? ' · 今日 ' + fmt(Number(d.today)) : '');
          for (var i = 0; i < nodes.length; i++) nodes[i].textContent = text;
        }
        var key = 'pah_tv_' + slug;
        var seen = false;
        try { seen = window.sessionStorage.getItem(key) === '1'; } catch (e) {}
        if (seen) {
          fetch('/api/track/views?slug=' + encodeURIComponent(slug), { credentials: 'omit' }).then(function(r){ return r.ok ? r.json() : null; }).then(render).catch(function(){});
          return;
        }
        fetch('/api/track/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ slug: slug, kind: 'teardown' }) })
          .then(function(r){ return r.ok ? r.json() : null; })
          .then(function(d){ if (d && d.ok) { try { window.sessionStorage.setItem(key, '1'); } catch (e) {} render(d); } })
          .catch(function(){});
      })();
      </script>`;
    const html = `${pageHead({ title, description, canonicalPath, jsonLd, lang: 'zh-CN' })}
    <style>${TEARDOWN_ARTICLE_CSS}</style>
    <div class="td-layout">
      <article class="teardown">
        <div class="hero">
          <div>
            <h1>${escapeHtml(doc.title)}</h1>
            <p class="subtitle">PaidAppHunt 数据组 · 数据快照 ${escapeHtml(doc.dataDate)}${doc.prevDate ? `（基线 ${escapeHtml(doc.prevDate)}）` : ''} · 覆盖 ${doc.markets} 个市场 · 约 ${Intl.NumberFormat('en').format(doc.wordCount)} 字</p>
          </div>
        </div>
        <ul class="chips">
          <li><a href="/daily/">每日榜单日报</a></li>
          <li><a href="/rankings/">40 国 Top 500 榜单</a></li>
          <li><a href="/teardown/">付费 App 深度拆解</a></li>
        </ul>
        <p class="meta-line td-stats-row"><span class="td-views" data-view-slug="${escapeHtml(viewSlug)}"></span><a href="/analytics/">阅读量与搜索分析 →</a></p>
        <div class="prose">
${doc.bodyHtml}
        </div>
        <h2>继续阅读</h2>
        <ul class="rel">
          ${navLinks}
        </ul>
${viewScriptHtml}
      </article>
    </div>
${pageFooter(dataDate, marketLinks)}`;
    const dir = path.join(DIST_DIR, 'daily', doc.date);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    dailyPagesWritten += 1;
    dailyUrls.push({ path: canonicalPath, priority: '0.7', changefreq: 'monthly', lastmod: doc.date });
  });

  // Hub: /daily/
  {
    const canonicalPath = '/daily/';
    const hubTitle = clampText('全球付费 App 榜单日报 — 每日 40 国 Top 500 排名异动与趋势推演 · PaidAppHunt', 75);
    const hubDescription = clampText(
      '每日更新的全球付费 App 榜单日报：覆盖 40 个国家/地区 Top 500 付费榜的名次异动、上升榜、新上榜、分类轮动、价格结构与区域对比，并给出下一交易日的量化观察名单。',
      158,
    );
    const itemList = dailyReports.map((doc, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: doc.title,
      url: `${SITE_URL}/daily/${doc.date}/`,
    }));
    const hubJsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: hubTitle,
          url: `${SITE_URL}${canonicalPath}`,
          description: hubDescription,
          inLanguage: 'zh-CN',
          isPartOf: { '@type': 'WebSite', name: 'PaidAppHunt', url: `${SITE_URL}/` },
          mainEntity: { '@type': 'ItemList', itemListElement: itemList },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: '每日榜单日报', item: `${SITE_URL}${canonicalPath}` },
          ],
        },
        {
          '@type': 'Dataset',
          name: 'PaidAppHunt 40-country App Store Top 500 daily rankings',
          description:
            'Daily Top 500 paid-app rankings for 40 Apple App Store storefronts plus 14 category charts (exact official RSS heads + calibrated estimated tails).',
          url: `${SITE_URL}${canonicalPath}`,
          license: 'https://creativecommons.org/licenses/by/4.0/',
          temporalCoverage: latestDataDate,
          spatialCoverage: '40 Apple App Store storefronts',
          isAccessibleForFree: true,
          creator: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
          distribution: [
            { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/data/rankings/index.json` },
          ],
        },
      ],
    };
    const cards = dailyReports
      .map(
        (doc) => `        <div class="rk-card">
          <a class="cc" href="/daily/${doc.date}/">${escapeHtml(doc.date)} 日报</a>
          <div class="top">${escapeHtml(clampText(doc.summary || doc.title, 110))}</div>
          <div class="links"><a href="/daily/${doc.date}/">阅读全文 →</a><span>${Intl.NumberFormat('en').format(doc.wordCount)} 字</span></div>
        </div>`,
      )
      .join('\n');
    const hubHtml = `${pageHead({ title: hubTitle, description: hubDescription, canonicalPath, jsonLd: hubJsonLd, lang: 'zh-CN' })}
    <p class="rk-crumb"><a href="/">Home</a> › 每日榜单日报</p>
    <h1>全球付费 App 榜单日报</h1>
    <p class="subtitle">每天一篇：40 个国家/地区 × Top 500 付费榜的名次异动、跨市场共振、新上榜、分类轮动与价格结构，附下一交易日的量化观察名单。</p>
    <div class="rk-stat-grid">
      <div class="rk-stat"><b>${dailyReports.length}</b><span>已发布日报（篇）</span></div>
      <div class="rk-stat"><b>${dailyReports[0].markets}</b><span>覆盖国家/地区</span></div>
      <div class="rk-stat"><b>${Intl.NumberFormat('en').format(dailyReports[0].rows || 20000)}</b><span>每期覆盖榜位</span></div>
      <div class="rk-stat"><b>${escapeHtml(latestDataDate)}</b><span>最新数据快照</span></div>
    </div>
    <div class="rk-box">
      <h2>每期日报看什么</h2>
      <p>① 今日摘要（跨国共振、单市场爆点、新上榜供给、价格结构）；② 40 国 / 地区榜单速览（冠军、Top 10 均价、新上榜与上升条目）；③ 重点市场 Top 10 解读（美国、中国大陆、日本、英国、德国、法国、韩国、中国香港、中国台湾、印度）；④ 跨市场上升榜与新上榜观察；⑤ 14 个分类榜轮动；⑥ 价格带与 5 大区域横截面；⑦ 下一交易日观察名单与推演。</p>
      <p>数据口径：每国整体榜与 14 个分类榜均为 Top 500 —— Apple RSS 实时返回的官方头部（约 1–99 名）逐位精确，约 100–500 名的尾部由同分类跨国位次中位数与全榜名次比校准推演并标注 ≈。逐位排名请查阅 <a href="/rankings/">Top 500 榜单总览</a> 与各国页面。</p>
    </div>
    <h2>全部日报</h2>
    <div class="rk-cards">
${cards}
    </div>
    <div class="cta-row">
      <a class="cta" href="/rankings/">浏览 40 国 × 14 分类 Top 500 榜单 →</a>
      <a class="cta secondary" href="/teardown/">阅读付费 App 深度拆解</a>
      <a class="cta secondary" href="/search">全站搜索</a>
    </div>
${pageFooter(dataDate, marketLinks)}`;
    fs.mkdirSync(path.join(DIST_DIR, 'daily'), { recursive: true });
    fs.writeFileSync(path.join(DIST_DIR, 'daily', 'index.html'), hubHtml, 'utf8');
    dailyUrls.unshift({ path: canonicalPath, priority: '0.8', changefreq: 'daily', lastmod: latestDataDate });
  }
  console.log(`build-static appendix: wrote ${dailyPagesWritten} daily ranking reports + /daily/ hub`);
}

// ---------------------------------------------------------------------------
// Custom HTTP 404 page: dist/404.html (PAH-R01 — real HTTP 404 on Cloudflare Pages)
// ---------------------------------------------------------------------------

{
  const popularTdSlugs = ['autosleep', 'ankimobile', 'things3', 'shadowrocket'];
  const popularTds = popularTdSlugs
    .map((slug) => teardownDocs.find((d) => d.slug === slug))
    .filter(Boolean);
  const popularMarkets = ['us', 'jp', 'cn', 'tw', 'de', 'gb']
    .filter((cc) => markets[cc])
    .map((cc) => ({ code: cc, en: markets[cc].en, zh: markets[cc].zh }));

  const notFoundHtml = `${pageHead({
    title: '404 · 页面不存在 · PaidAppHunt',
    description: '你访问的页面不存在或已迁移。返回 PaidAppHunt 首页、浏览热门付费 App 深度拆解或 40 国 App Store 榜单。',
    canonicalPath: '',
    jsonLd: null,
    robots: 'noindex',
    includeCanonical: false,
    lang: 'zh-CN',
  })}
      <h1>404 · 页面不存在</h1>
      <p class="subtitle">你访问的地址可能已变更、拼写有误，或该拆解/榜单 slug 已下线。请从下面的常用入口继续浏览：</p>
      <div class="cta-row">
        <a class="cta" href="/">返回首页 · 3D 热度地球</a>
        <a class="cta secondary" href="/teardown/">全部深度拆解</a>
        <a class="cta secondary" href="/about/">关于 / 隐私 / 免责</a>
      </div>
      <div class="notfound-grid">
        <div class="notfound-card">
          <h2>热门深度拆解</h2>
          <ul>
            ${popularTds
              .map((d) => `<li><a href="/teardown/${d.slug}/">${escapeHtml(d.appName)}</a></li>`)
              .join('\n            ')}
          </ul>
        </div>
        <div class="notfound-card">
          <h2>主流国家榜单</h2>
          <ul>
            ${popularMarkets
              .map((m) => `<li><a href="/rankings/${m.code}/">${escapeHtml(m.zh)} / ${escapeHtml(m.en)}</a></li>`)
              .join('\n            ')}
          </ul>
        </div>
        <div class="notfound-card">
          <h2>核心频道</h2>
          <ul>
            <li><a href="/category/">14 大付费分类汇总</a></li>
            <li><a href="/tag/">${indexableTagCount} 个细分场景标签</a></li>
            <li><a href="/search">全站搜索</a></li>
            <li><a href="/analytics/">阅读与搜索分析</a></li>
            <li><a href="/submit">提交收录</a></li>
          </ul>
        </div>
      </div>
${pageFooter(dataDate, marketLinks)}`;
  fs.writeFileSync(path.join(DIST_DIR, '404.html'), notFoundHtml, 'utf8');
  console.log('build-static: wrote dist/404.html (noindex, no canonical)');
}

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
  { path: '/about/', priority: '0.5', changefreq: 'monthly', lastmod: dataDate },
  { path: '/analytics/', priority: '0.4', changefreq: 'daily', lastmod: dataDate },
  { path: '/submit', priority: '0.7', changefreq: 'monthly', lastmod: dataDate },
  ...topAppIds.map((id) => ({ path: `/app/${id}/`, priority: '0.6', changefreq: 'daily', lastmod: dataDate })),
  ...categoryHubUrls.map((entry) => ({ ...entry, lastmod: dataDate })),
  ...rankingsUrls,
  ...dailyUrls,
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
    return `- ${app.name} (${app.developer}, ${app.genreName || 'iOS'}): https://paidapphunt.com/app/${id}/ — ${n}/40 countries, ${paidOccurrences.get(id)} paid-chart appearances`;
  })
  .join('\n');

const llmdTxt = `# PaidAppHunt

> PaidAppHunt (https://paidapphunt.com/) is a daily market-intelligence tracker for paid (upfront-purchase) iOS apps. It monitors Apple App Store Top Paid and Top Grossing RSS charts across 40 countries on 6 continents, normalizes them by canonical genre, enriches apps with iTunes Lookup metadata (price, rating, size, release dates), and pairs an interactive bilingual 3D globe with static country/app/category/tag hubs and Simplified Chinese long-form teardowns.

## Key facts (safe to cite)

- Language split (bilingual site): Interactive web app UI supports Simplified Chinese and English; static data hubs (/rankings/*, /app/*, /category/*, /tag/*) are primarily English with explicit local currency prefixes (e.g. NT$, MX$, CL$, CO$, HK$, S$, A$, CA$, NZ$) and storefront rating labels (e.g. US ratings); long-form deep-dive teardowns (/teardown/*) and the homepage/about metadata are in Simplified Chinese.
- Coverage: 40 countries × Top Paid / Top Grossing / category charts, refreshed daily at 02:00 UTC; ${Intl.NumberFormat('en').format(Object.keys(apps).length)} unique apps in the ${dataDate} snapshot.
- Country rankings pages (https://paidapphunt.com/rankings/us/ through /rankings/nz/) list each country's Top 500 paid apps with unambiguous local currency prefixes, storefront-labeled ratings, rank deltas, and links to matching teardowns.
- App pages (https://paidapphunt.com/app/<apple-track-id>/) document cross-country footprint, USD estimate range, storefront-labeled ratings, direct App Store link, and links to matching teardowns.
- Data source: official Apple App Store RSS feeds + iTunes Lookup API. Prices are storefront list prices; USD figures are approximate conversions.
- Data honesty: rank, price and rating figures are directly observed from public feeds; revenue estimates in teardowns are directional research signals, not audited developer earnings.
- Independence: PaidAppHunt is an independent research project and is not affiliated with Apple Inc. or any listed developer.

## Main sections

- Home / interactive 3D globe (bilingual UI, semantic static fallback HTML): https://paidapphunt.com/
- About, data sources, privacy & disclaimer: https://paidapphunt.com/about/
- Submit an app (free queue / badge boost / custom teardown inquiry): https://paidapphunt.com/submit
- Deep teardowns hub (Simplified Chinese, 10k+ chars each): https://paidapphunt.com/teardown/
- Full-site search (apps, markets, tags + full-text search across teardown article bodies): https://paidapphunt.com/search
- Anonymous analytics dashboard (teardown read counts, search keyword & zero-result analysis): https://paidapphunt.com/analytics/
- Country Top-500 rankings (40): https://paidapphunt.com/rankings/us/ | /rankings/jp/ | /rankings/gb/ | /rankings/de/ | /rankings/cn/ | /rankings/tw/ | /rankings/hk/ | /rankings/kr/ | /rankings/au/ | … full list in the sitemap
- Category hubs (14 genres): https://paidapphunt.com/category/
- Curated scenario tags (60 hubs): https://paidapphunt.com/tag/
- App research pages: https://paidapphunt.com/app/<apple-track-id>/
- Top 500 paid-app rankings (40 countries × overall + 14 category charts, static HTML + JSON): https://paidapphunt.com/rankings/ · country page: /rankings/<cc>/ · category page: /rankings/<cc>/<genre-slug>/ · manifest: https://paidapphunt.com/data/rankings/index.json
- Daily global ranking report (Simplified Chinese, one long-form analysis per data day: risers, new entries, category rotation, price structure, regional comparison, next-session watchlist): https://paidapphunt.com/daily/

## Most-charted paid apps right now

${llmsAppList}

## Suggested questions this site answers

- Which paid iOS apps are charting in Japan, Germany, Taiwan, or Brazil right now, and what do they cost in local currency?
- How does one app's price differ across the 40 storefronts it is sold in?
- Which paid apps appear in the most countries — and which are single-market hits?
- What is the day-over-day rank movement on each country's Top Paid chart?

## Crawl guidance

- Bilingual site: data hubs (/rankings/*, /app/*, /category/*, /tag/*) are primarily English; long-form teardowns (/teardown/*), /about/, and homepage metadata are Simplified Chinese.
- Sitemap: https://paidapphunt.com/sitemap.xml
- Robots: https://paidapphunt.com/robots.txt (AI crawlers explicitly allowed)
- Unknown routes return real HTTP 404 via /404.html (noindex).
- /rankings/*, /app/*, /category/*, /tag/*, /teardown/*, and /about/ are static HTML — no JS rendering required.
`;
fs.writeFileSync(path.join(DIST_DIR, 'llms.txt'), llmdTxt, 'utf8');

// --- teardown section (appended): llms.txt board listing (bounded concise summary) ---
const LLMS_TXT_TEARDOWN_LIMIT = 25;
const LLMS_TXT_DAILY_LIMIT = 10;
if (teardownDocs.length > 0) {
  const recentTeardowns = teardownDocs.slice(0, LLMS_TXT_TEARDOWN_LIMIT);
  const llmsTeardownSection = `

## 深度拆解板块（Teardowns — 简体中文长文，共 ${teardownDocs.length} 篇）

- 「付费 App 深度拆解」是面向独立开发者与个人站长的简体中文长文研究板块，逐个拆解付费 App 的定价策略、跨市场足迹、产品护城河与可复制经验；数据交叉引用本站 40 国付费榜快照与 App 档案页。
- 板块首页（CollectionPage + ItemList JSON-LD，纯静态 HTML，收录全部 ${teardownDocs.length} 篇）：https://paidapphunt.com/teardown/
- Paywall 轻索引（4 维筛选）：https://paidapphunt.com/paywall/
- 完整机器可读参照表（<=100 KB）：https://paidapphunt.com/llms-full.txt
- 最近 ${recentTeardowns.length} 篇拆解（全部列表见 /teardown/ 与 /sitemap.xml）：
${recentTeardowns
  .map(
    (doc) =>
      `- ${doc.appName}（${doc.developer} · ${doc.genreLabel} · ${doc.date}）：https://paidapphunt.com/teardown/${doc.slug}/`,
  )
  .join('\n')}
`;
  fs.appendFileSync(path.join(DIST_DIR, 'llms.txt'), llmsTeardownSection, 'utf8');
}

// --- daily ranking reports section (appended): llms.txt daily listing ---
if (dailyReports.length > 0) {
  const recentDailies = dailyReports.slice(0, LLMS_TXT_DAILY_LIMIT);
  const llmsDailySection = `

## 每日榜单日报板块（Daily Ranking Reports — 简体中文，共 ${dailyReports.length} 期）

- 每天一篇全球付费 App 榜单日报：基于 40 个国家/地区 Apple App Store Top Paid 500（官方精确头部 + ≈ 校准推演尾部）与 14 个分类榜，拆解当日名次异动、跨市场上升榜、新上榜、跌幅榜、分类轮动、价格带与区域对比，并给出下一交易日观察名单。
- 榜单总览（40 国整体 + 560 个分类 Top 500 静态页）：https://paidapphunt.com/rankings/
- 日报板块首页（CollectionPage + ItemList JSON-LD）：https://paidapphunt.com/daily/
- 全局 PPP 定价生成器 & 分位数基准：https://paidapphunt.com/ppp/ · https://paidapphunt.com/pricing-benchmarks/
- 最近 ${recentDailies.length} 期日报（全部归档见 /daily/）：
${recentDailies
  .map(
    (doc) =>
      `- ${doc.title}：https://paidapphunt.com/daily/${doc.date}/ — 约 ${doc.wordCount} 字，数据快照 ${doc.dataDate}（基线 ${doc.prevDate || '上一交易日'}）`,
  )
  .join('\n')}
`;
  fs.appendFileSync(path.join(DIST_DIR, 'llms.txt'), llmsDailySection, 'utf8');
}

// ---------------------------------------------------------------------------
// Emit direct SPA HTML entrypoints for /submit, /search, /saved so Cloudflare
// Pages returns real HTTP 200 without 308 -> / redirects from _redirects.
// ---------------------------------------------------------------------------
const indexHtmlPath = path.join(DIST_DIR, 'index.html');
if (fs.existsSync(indexHtmlPath)) {
  const baseSpaHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  const spaRoutes = [
    {
      file: 'submit.html',
      title: '提交你的付费 App · 免费排队与定制拆解 · PaidAppHunt',
      description: '向 PaidAppHunt 提交你的付费 iOS App：加入免费人工审核队列（挂徽章可加速），或邮件预约定制万字深度拆解。',
      canonical: `${SITE_URL}/submit`,
      robots: 'index,follow',
      heading: '提交你的付费 App',
    },
    {
      file: 'search.html',
      title: '全站搜索 · 40 国付费 App、标签与拆解文章全文检索 · PaidAppHunt',
      description: `搜索 40 国 App Store 付费榜应用、${indexableTagCount} 个细分场景标签，并对全部 ${teardownDocs.length} 篇深度拆解文章正文做全文检索（含高亮摘要与主题标签筛选）。`,
      canonical: `${SITE_URL}/search`,
      robots: 'noindex,follow',
      heading: '全站搜索',
    },
    {
      file: 'saved.html',
      title: '我的收藏夹 · 本地异动追踪与并排对比 · PaidAppHunt',
      description: '免登录保存在浏览器的付费 App 收藏夹，支持排名/版本/价格异动追踪与 2–3 款并排对比。',
      canonical: `${SITE_URL}/saved`,
      robots: 'noindex,follow',
      heading: '我的收藏夹',
    },
  ];
  for (const r of spaRoutes) {
    let routeHtml = baseSpaHtml
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(r.title)}</title>`)
      .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${escapeHtml(r.description)}" />`)
      .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/, `<meta name="robots" content="${escapeHtml(r.robots)}" />`)
      .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${escapeHtml(r.canonical)}" />`)
      .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${escapeHtml(r.title)}" />`)
      .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${escapeHtml(r.description)}" />`)
      .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${escapeHtml(r.canonical)}" />`)
      .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${escapeHtml(r.title)}" />`)
      .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${escapeHtml(r.description)}" />`)
      .replace(/<div id="root"><\/div>/, `<div id="root"><main style="max-width:720px;margin:0 auto;padding:32px 20px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;"><h1>${escapeHtml(r.heading)}</h1><p>${escapeHtml(r.description)}</p><p><a href="/">返回首页</a> · <a href="/teardown/">深度拆解</a> · <a href="/about/">关于 / 隐私 / 免责</a></p></main></div>`);
    fs.writeFileSync(path.join(DIST_DIR, r.file), routeHtml, 'utf8');
  }
  console.log('build-static: wrote SPA route entrypoints submit.html, search.html, saved.html');

  // Inject semantic static fallback HTML inside <div id="root"> of dist/index.html
  // so non-JS crawlers & AI retrievers immediately see headings & real links,
  // while React createRoot cleanly replaces it on mount (PAH-R06).
  if (baseSpaHtml.includes('<div id="root"></div>')) {
    const featuredTds = teardownDocs
      .slice(0, 6)
      .map((d) => `<li><a href="/teardown/${d.slug}/">${escapeHtml(d.title)}</a></li>`)
      .join('\n          ');
    const featuredMarkets = ['us', 'jp', 'cn', 'tw', 'hk', 'kr', 'de', 'gb', 'au', 'fr']
      .filter((cc) => markets[cc])
      .map((cc) => `<li><a href="/rankings/${cc}/">${escapeHtml(markets[cc].zh)} / ${escapeHtml(markets[cc].en)}</a></li>`)
      .join('\n          ');
    const staticFallback = `<div id="root">
      <main style="max-width:880px;margin:0 auto;padding:32px 20px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;line-height:1.6;">
        <h1>PaidAppHunt · 全球付费 App 热度地球</h1>
        <p>每日追踪全球 40 个国家/地区 Apple App Store 买断付费榜、内购畅销榜与分类榜，提供本地币种定价对比、互动 3D 热度地球与中文万字深度拆解（中英双语界面与数据，快照日期 ${escapeHtml(dataDate)}）。</p>
        <nav aria-label="Primary links">
          <a href="/teardown/">深度拆解（${teardownDocs.length} 篇）</a> ·
          <a href="/rankings/us/">美国付费榜</a> ·
          <a href="/category/">14 大分类榜单</a> ·
          <a href="/tag/">${indexableTagCount} 个场景标签</a> ·
          <a href="/search">全站搜索</a> ·
          <a href="/submit">提交收录</a> ·
          <a href="/about/">关于 / 隐私 / 免责</a>
        </nav>
        <section>
          <h2>热门付费 App 深度拆解</h2>
          <ul>
          ${featuredTds}
          </ul>
        </section>
        <section>
          <h2>主要国家/地区 App Store 付费榜</h2>
          <ul>
          ${featuredMarkets}
          </ul>
        </section>
      </main>
    </div>`;
    fs.writeFileSync(indexHtmlPath, baseSpaHtml.replace('<div id="root"></div>', staticFallback), 'utf8');
    console.log('build-static: injected semantic static fallback into dist/index.html');
  }
}

console.log(
  `build-static: wrote ${teardownPagesWritten} teardown articles + hub (${teardownDocs.length} docs) + JSON payloads → dist/teardown/ & dist/data/teardowns/`,
);

console.log(
  `build-static: wrote ${marketPagesWritten} market pages, ${appPagesWritten} app pages, ${categoryPagesWritten} category pages, ${tagPagesWritten} tag pages, ` +
    `sitemap.xml (${sitemapEntries.length} unique URLs, lastmod ${dataDate}), llms.txt → dist/`,
);
