import fs from 'node:fs';
import path from 'node:path';
import {
  extractStorefrontCode,
  formatAppHeadlinePrice,
  formatLocalPrice,
  STOREFRONT_CURRENCY,
} from './lib/currency.mjs';

/**
 * PaidAppHunt — Growth, GEO, Micro-Tool & Open Dataset Builder
 *
 * Runs right after `node scripts/build-static.mjs` with zero extra npm deps:
 *   1. dist/data/diff-summary.json          — 40-market paid:* diff vs prev-charts.json
 *   2. dist/rss/price-drops.xml             — valid RSS 2.0 feed of verified price drops
 *      dist/rss/movers.xml                  — valid RSS 2.0 feed of true new entrants & climbers
 *   3. dist/ppp/index.html                  — Global PPP Pricing Generator micro-tool
 *      dist/ppp/<cat-slug>/index.html       — 14 category PPP views
 *      dist/ppp/app/<id>/index.html         — Top 25 cross-country app PPP breakdowns
 *      dist/pricing-benchmarks/index.html   — P25 / Median / P75 across major storefronts
 *   4. dist/vs/*, dist/pricing-model/*, dist/alternatives/*
 *      — Seed comparison / pricing-model / alternatives pages gated by strict 3-rule
 *        Thin-Content Build Gate (noindex + excluded from sitemap when failing!)
 *   5. dist/paywall/index.html              — Lightweight 4-dimension Paywall Index
 *   6. dist/llms-full.txt (<= 100 KB)       — GEO full context sheet
 *      dist/data/paid-ios-apps-index-YYYY-MM.{csv,json} — CC BY 4.0 open snapshot
 *      dist/api/v1/{apps,benchmarks}.json   — Static read-only JSON API
 *   7. dist/sitemap.xml                     — Merge new indexable URLs (deduped)
 */

const SITE_URL = (process.env.VITE_SITE_URL || 'https://paidapphunt.com').replace(/\/+$/, '');
const DATA_DIR = path.resolve('public/data');
const GLOBAL_CHARTS_FILE = path.join(DATA_DIR, 'global-charts.json');
const PREV_CHARTS_FILE = path.join(DATA_DIR, 'prev-charts.json');
const RANKINGS_INDEX_FILE = path.join(DATA_DIR, 'rankings/index.json');
const TAGS_FILE = path.join(DATA_DIR, 'tags.json');
const TEARDOWNS_DIR = path.resolve('content/teardowns');
const DIST_DIR = path.resolve('dist');
const SITEMAP_FILE = path.join(DIST_DIR, 'sitemap.xml');
const CONTACT_EMAIL = 'submit@paidapphunt.com';
const GTM_ID = 'GTM-5WTTQ959';
const MAX_LLMS_FULL_BYTES = 102400;
const TOP_APP_PAGES_LIMIT = 200; // Matches build-static.mjs
const TOP_PPP_APPS_LIMIT = 25;
const OPEN_DATASET_LIMIT = 200;
const MAJOR_BENCHMARK_MARKETS = ['us', 'jp', 'gb', 'de', 'cn', 'tw', 'hk', 'kr', 'au', 'fr'];
const PRICE_DIFF_MARKETS = new Set([
  'us', 'gb', 'de', 'fr', 'jp', 'cn', 'tw', 'hk', 'kr', 'au', 'ca', 'sg',
  'es', 'it', 'nl', 'se', 'ch', 'br', 'mx', 'in',
]);
const MANDATORY_DISCLAIMER = '仅展示公开 Storefront 标价，不含税差/汇兑，不提供代充教程。';
const ICON_FALLBACK_PALETTE = [
  '#2563eb', '#0891b2', '#7c3aed', '#db2777', '#ea580c',
  '#059669', '#d97706', '#4f46e5', '#0d9488', '#dc2626',
];

function monogramColor(seed) {
  let h = 0;
  const s = String(seed || 'App');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return ICON_FALLBACK_PALETTE[h % ICON_FALLBACK_PALETTE.length];
}

function monogramInitials(name) {
  const clean = String(name || '').replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && /[A-Za-z]/.test(parts[0][0] || '')) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'AP';
}

function renderAppIconHtml(iconUrl, appName, sizePx = 42, radiusPx = 10) {
  const initials = monogramInitials(appName);
  const bg = monogramColor(appName);
  if (iconUrl) {
    return `<img src="${escapeHtml(iconUrl)}" alt="" width="${sizePx}" height="${sizePx}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-initials="${escapeHtml(initials)}" data-bg="${bg}" />`;
  }
  return `<span class="icon-fallback" style="width:${sizePx}px;height:${sizePx}px;border-radius:${radiusPx}px;background:${bg};font-size:${sizePx >= 40 ? 13 : 11}px;" aria-hidden="true">${escapeHtml(initials)}</span>`;
}

// ---------------------------------------------------------------------------
// Helpers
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

function escapeCsv(value) {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function serializeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function serializeInlineJson(data) {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function clampText(raw, maxLen) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = (lastSpace > maxLen / 3 ? cut.slice(0, lastSpace) : cut).trim();
  return `${base.replace(/[\s&·\-–—:,;]+$/u, '').trim()}…`;
}

function writeFileEnsureDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function appStoreLink(id) {
  return `https://apps.apple.com/app/id${id}`;
}

function formatUsd(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `$${n.toFixed(2)}`;
}

function quantile(sortedValues, q) {
  if (!sortedValues.length) return null;
  if (sortedValues.length === 1) return sortedValues[0];
  const pos = (sortedValues.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const v = sortedValues[base + 1] !== undefined
    ? sortedValues[base] + rest * (sortedValues[base + 1] - sortedValues[base])
    : sortedValues[base];
  return Number(v.toFixed(2));
}

function median(values) {
  const clean = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  return quantile(clean, 0.5);
}

function toRfc822(dateStr) {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? `${dateStr}T02:00:00Z` : dateStr;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

/**
 * Parse localized App Store price string (handles Rp 19ribu, 59.000đ, $2.290 CLP,
 * $ 4.000,00 COP, 6,99 € EUR, ¥1,300 JPY, ￦10,800 KRW, etc.)
 */
function parseLocalPriceNumber(raw, currencyCode) {
  const s = String(raw ?? '').replace(/\u00a0/g, ' ').trim();
  if (!s) return null;
  const cur = String(currencyCode || '').toUpperCase();
  const lower = s.toLowerCase();

  let multiplier = 1;
  if (cur === 'IDR' || lower.includes('rp')) {
    if (lower.includes('juta')) multiplier = 1_000_000;
    else if (lower.includes('ribu') || /\brb\b/.test(lower)) multiplier = 1_000;
  }

  let cleaned = s.replace(/[^\d.,]/g, '');
  if (!cleaned) return null;

  const dotThousandsCommaDecimal = new Set(['EUR', 'BRL', 'PLN', 'SEK', 'NOK', 'DKK', 'COP']);
  const dotThousandsOnly = new Set(['CLP', 'IDR', 'VND']);

  if (dotThousandsOnly.has(cur)) {
    cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
  } else if (dotThousandsCommaDecimal.has(cur)) {
    if (cleaned.includes('.') && cleaned.includes(',')) {
      if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    } else if (cleaned.includes(',')) {
      cleaned = cleaned.replace(',', '.');
    }
  } else {
    if (cleaned.includes(',') && cleaned.includes('.')) {
      if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
        cleaned = cleaned.replace(/,/g, '');
      } else {
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      }
    } else if (cleaned.includes(',')) {
      const parts = cleaned.split(',');
      if (parts.length === 2 && parts[1].length <= 2) {
        cleaned = cleaned.replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    }
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num * multiplier;
}

const CURRENCY_FORMAT_META = {
  USD: { symbol: '$', prefix: true, decimals: 2, round: '99' },
  CAD: { symbol: 'CA$', prefix: true, decimals: 2, round: '99' },
  MXN: { symbol: 'MX$', prefix: true, decimals: 0, round: 'int9' },
  BRL: { symbol: 'R$', prefix: true, decimals: 2, round: '90' },
  CLP: { symbol: 'CL$', prefix: true, decimals: 0, round: 'hundred90' },
  COP: { symbol: 'CO$', prefix: true, decimals: 0, round: 'thousand900' },
  GBP: { symbol: '£', prefix: true, decimals: 2, round: '99' },
  EUR: { symbol: '€', prefix: true, decimals: 2, round: '99' },
  SEK: { symbol: '', suffix: ' kr', prefix: false, decimals: 0, round: 'int9' },
  NOK: { symbol: '', suffix: ' kr', prefix: false, decimals: 0, round: 'int9' },
  DKK: { symbol: '', suffix: ' kr', prefix: false, decimals: 0, round: 'int9' },
  CHF: { symbol: 'CHF ', prefix: true, decimals: 2, round: '00' },
  PLN: { symbol: '', suffix: ' zł', prefix: false, decimals: 2, round: '99' },
  AED: { symbol: 'AED ', prefix: true, decimals: 2, round: '99' },
  SAR: { symbol: 'SAR ', prefix: true, decimals: 2, round: '99' },
  ILS: { symbol: '₪', prefix: true, decimals: 2, round: '90' },
  ZAR: { symbol: 'R', prefix: true, decimals: 2, round: '99' },
  CNY: { symbol: '¥', prefix: true, decimals: 0, round: 'int' },
  HKD: { symbol: 'HK$', prefix: true, decimals: 0, round: 'int' },
  TWD: { symbol: 'NT$', prefix: true, decimals: 0, round: 'int0' },
  JPY: { symbol: '¥', prefix: true, decimals: 0, round: 'hundred' },
  KRW: { symbol: '₩', prefix: true, decimals: 0, round: 'hundred' },
  SGD: { symbol: 'S$', prefix: true, decimals: 2, round: '98' },
  INR: { symbol: '₹', prefix: true, decimals: 0, round: 'int9' },
  IDR: { symbol: 'Rp ', prefix: true, decimals: 0, round: 'thousand' },
  THB: { symbol: '฿', prefix: true, decimals: 0, round: 'int9' },
  VND: { symbol: '', suffix: 'đ', prefix: false, decimals: 0, round: 'thousand' },
  MYR: { symbol: 'RM', prefix: true, decimals: 2, round: '90' },
  PHP: { symbol: '₱', prefix: true, decimals: 0, round: 'int9' },
  AUD: { symbol: 'A$', prefix: true, decimals: 2, round: '99' },
  NZD: { symbol: 'NZ$', prefix: true, decimals: 2, round: '99' },
};

function roundSuggestedLocal(rawAmount, cur) {
  const n = Math.max(0.49, Number(rawAmount) || 0);
  const meta = CURRENCY_FORMAT_META[cur] || { decimals: 2, round: '99' };
  switch (meta.round) {
    case '99': return Math.max(0.99, Math.round(n) - 0.01);
    case '98': return Math.max(0.98, Math.round(n) - 0.02);
    case '90': return Math.max(0.90, Math.round(n) - 0.10);
    case '00': return Math.max(1.00, Math.round(n));
    case 'int': return Math.max(1, Math.round(n));
    case 'int0': return Math.max(10, Math.round(n / 10) * 10);
    case 'int9': {
      const r = Math.round(n / 10) * 10 - 1;
      return Math.max(9, r);
    }
    case 'hundred': return Math.max(100, Math.round(n / 100) * 100);
    case 'hundred90': return Math.max(990, Math.round(n / 1000) * 1000 - 10);
    case 'thousand': return Math.max(1000, Math.round(n / 1000) * 1000);
    case 'thousand900': return Math.max(900, Math.round(n / 1000) * 1000 - 100);
    default: return Number(n.toFixed(2));
  }
}

function formatCurrencyAmount(amount, cur) {
  const meta = CURRENCY_FORMAT_META[cur] || { symbol: `${cur} `, prefix: true, decimals: 2 };
  const formatted = Intl.NumberFormat('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(amount);
  return meta.prefix ? `${meta.symbol}${formatted}` : `${formatted}${meta.suffix || ''}`;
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

function stripMarkdownPlain(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTeardownBullets(rawBody, keywords, maxBullets = 3) {
  const lines = String(rawBody || '').split(/\r?\n/);
  const picked = [];
  const seen = new Set();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('|') || trimmed.startsWith('---')) continue;
    if (trimmed.length < 35 || trimmed.length > 260) continue;
    if (keywords.length && !keywords.some((kw) => trimmed.toLowerCase().includes(kw.toLowerCase()))) continue;
    const plain = stripMarkdownPlain(trimmed);
    if (plain.length < 28 || seen.has(plain)) continue;
    seen.add(plain);
    picked.push(clampText(plain, 170));
    if (picked.length >= maxBullets) break;
  }
  return picked;
}

// ---------------------------------------------------------------------------
// Shared HTML Shell (matching scripts/build-static.mjs tokens verbatim)
// ---------------------------------------------------------------------------

const GROWTH_CSS = `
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
    --cool: light-dark(#0284c7, #38bdf8);
    --link: light-dark(#0369a1, #7dd3fc);
    --good: light-dark(#059669, #34d399);
    --bad: light-dark(#dc2626, #f87171);
    --new: light-dark(#7c3aed, #a78bfa);
    --card: light-dark(#ffffff, #0f172a);
    --card-inset: light-dark(#f8fafc, #0b1220);
    --cta-bg: light-dark(#0284c7, #0ea5e9);
    --cta-bg-hover: light-dark(#0369a1, #38bdf8);
    --cta-fg: light-dark(#ffffff, #04121f);
    --badge-bg: light-dark(rgba(2, 132, 199, 0.10), rgba(56, 189, 248, 0.12));
    --badge-border: light-dark(rgba(2, 132, 199, 0.35), rgba(56, 189, 248, 0.45));
    --bad-bg: light-dark(rgba(220, 38, 38, 0.10), rgba(248, 113, 113, 0.14));
    --good-bg: light-dark(rgba(5, 150, 105, 0.10), rgba(52, 211, 153, 0.14));
    --blue-bg: light-dark(rgba(2, 132, 199, 0.10), rgba(56, 189, 248, 0.16));
  }
  :root:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; }
  :root:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0 20px 56px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', Helvetica, Arial, sans-serif;
    background-color: var(--bg);
    background-image: var(--bg-radial);
    background-attachment: fixed;
    color: var(--fg-body); line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 980px; margin: 0 auto; }
  a { color: var(--link); text-decoration: none; }
  a:hover { text-decoration: underline; }
  header.site {
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;
    padding: 14px 0; border-bottom: 1px solid var(--border); margin-bottom: 24px;
  }
  header.site .brand { font-weight: 800; font-size: 18px; color: var(--fg-strong); letter-spacing: .2px; }
  header.site .brand span { color: var(--cool); }
  header.site nav { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
  header.site nav a { font-size: 13px; color: var(--fg-muted); }
  header.site nav a.active { color: var(--cool); font-weight: 700; }
  h1 { font-size: 28px; line-height: 1.25; margin: 0 0 8px; color: var(--fg-strong); }
  h2 { font-size: 17px; margin: 30px 0 12px; color: var(--fg-strong); }
  h3 { font-size: 15px; margin: 18px 0 8px; color: var(--fg); }
  .crumb { font-size: 12px; color: var(--fg-subtle); margin-bottom: 12px; }
  .subtitle { color: var(--fg-muted); font-size: 14px; margin: 0 0 18px; }
  .meta-line { color: var(--fg-subtle); font-size: 12px; margin: 0 0 18px; }
  .stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin: 16px 0 22px; }
  .stat { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
  .stat b { display: block; font-size: 20px; color: var(--fg-strong); font-variant-numeric: tabular-nums; }
  .stat span { font-size: 11px; color: var(--fg-subtle); text-transform: uppercase; letter-spacing: .06em; }
  .panel { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; margin: 18px 0; }
  .controls { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 140px; }
  .field label { font-size: 11px; color: var(--fg-subtle); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
  .field input, .field select {
    height: 38px; padding: 0 10px; border-radius: 9px; border: 1px solid var(--border-strong);
    background: var(--card-inset); color: var(--fg-strong); font-size: 14px;
  }
  .btn {
    height: 38px; padding: 0 14px; border-radius: 9px; border: 1px solid var(--border-strong);
    background: var(--card-inset); color: var(--fg-strong); font-size: 13px; font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
  }
  .btn:hover { background: var(--surface-muted); }
  .btn.primary { background: var(--cta-bg); border-color: transparent; color: var(--cta-fg); }
  .btn.primary:hover { background: var(--cta-bg-hover); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 18px; }
  .chip {
    display: inline-block; font-size: 12px; padding: 4px 10px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--card); color: var(--fg-muted);
  }
  .chip.active { border-color: var(--cool); color: var(--cool); font-weight: 700; background: var(--badge-bg); }
  .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; background: var(--card); margin: 14px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 560px; }
  th {
    text-align: left; color: var(--fg-subtle); font-size: 11px; text-transform: uppercase; letter-spacing: .06em;
    padding: 10px; border-bottom: 1px solid var(--border); white-space: nowrap; background: var(--card-inset);
  }
  td { padding: 9px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .price { color: var(--accent); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .badge {
    display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap;
  }
  .badge.over { color: var(--bad); background: var(--bad-bg); }
  .badge.ok { color: var(--good); background: var(--good-bg); }
  .badge.under { color: var(--cool); background: var(--blue-bg); }
  .badge.warn { color: var(--accent); background: var(--surface-muted); border: 1px solid var(--border-strong); }
  .app-cell { display: flex; align-items: center; gap: 10px; }
  .app-cell img { width: 34px; height: 34px; border-radius: 8px; flex: none; object-fit: cover; background: var(--surface-muted); }
  .app-cell .dev { color: var(--fg-subtle); font-size: 11px; }
  .notice {
    border-left: 3px solid var(--accent); background: var(--card); border-radius: 0 10px 10px 0;
    padding: 12px 14px; margin: 16px 0; font-size: 13px; color: var(--fg-muted);
  }
  .notice.info { border-left-color: var(--cool); }
  .notice.good { border-left-color: var(--good); }
  .grid-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; margin: 16px 0; }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px;
    display: flex; flex-direction: column; gap: 8px;
  }
  .card-head { display: flex; gap: 10px; align-items: center; }
  .card-head img { width: 42px; height: 42px; border-radius: 10px; flex: none; object-fit: cover; background: var(--surface-muted); }
  .icon-fallback {
    display: inline-flex; align-items: center; justify-content: center; flex: none;
    color: #fff; font-weight: 700; letter-spacing: 0.02em; user-select: none;
  }
  .card-title { font-weight: 700; font-size: 14px; color: var(--fg-strong); line-height: 1.3; }
  .card-sub { font-size: 11px; color: var(--fg-subtle); }
  .card-desc { font-size: 12px; color: var(--fg-muted); line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin: 0; }
  .card-meta { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; font-size: 11px; }
  .card-foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding-top: 6px; border-top: 1px solid var(--border); }
  .faq details { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; margin: 8px 0; }
  .faq summary { cursor: pointer; font-weight: 600; color: var(--fg-strong); font-size: 14px; }
  .faq p { margin: 8px 0 2px; font-size: 13px; color: var(--fg-muted); }
  .toast { font-size: 12px; color: var(--good); margin-left: 6px; }
  ul.bullets { padding-left: 20px; margin: 10px 0; }
  ul.bullets li { margin: 6px 0; font-size: 14px; color: var(--fg-body); }
  footer.site-foot {
    margin-top: 44px; padding-top: 18px; border-top: 1px solid var(--border); font-size: 12px; color: var(--fg-subtle);
  }
  footer.site-foot .links { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 12px; font-size: 13px; }
  footer.site-foot .links a { color: var(--fg-body); }
  .disclaimer-strong { color: var(--fg-muted); font-weight: 600; }
  @media (max-width: 640px) {
    h1 { font-size: 22px; }
    .controls { align-items: stretch; }
    .field { flex: 1 1 130px; }
  }
`;

function renderHead({ title, description, canonicalPath, jsonLd, robots = 'index,follow', lang = 'zh-CN', activeNav = '' }) {
  const canonical = canonicalPath ? `${SITE_URL}${canonicalPath}` : '';
  const navItems = [
    { href: '/', label: 'Globe', key: 'home' },
    { href: '/rankings/', label: 'Top 500', key: 'rankings' },
    { href: '/ppp/', label: 'PPP', key: 'ppp' },
    { href: '/daily/', label: 'Daily', key: 'daily' },
    { href: '/teardown/', label: 'Teardowns', key: 'teardowns' },
    { href: '/paywall/', label: 'Paywalls', key: 'paywall' },
    { href: '/analytics/', label: 'Analytics', key: 'analytics' },
    { href: '/submit', label: 'Submit', key: 'submit' },
  ];
  const navHtml = navItems
    .map((n) => `<a href="${n.href}"${n.key === activeNav ? ' class="active"' : ''}>${escapeHtml(n.label)}</a>`)
    .join('\n          ');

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
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ''}
    <meta property="og:site_name" content="PaidAppHunt" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}" />` : ''}
    <meta property="og:image" content="${escapeHtml(`${SITE_URL}/og-image.png`)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(`${SITE_URL}/og-image.png`)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="alternate" type="application/rss+xml" title="PaidAppHunt Price Drops RSS" href="/rss/price-drops.xml" />
    <link rel="alternate" type="application/rss+xml" title="PaidAppHunt Chart Movers RSS" href="/rss/movers.xml" />
    ${jsonLd ? `<script type="application/ld+json">${serializeJsonLd(jsonLd)}</script>` : ''}
    <!-- Google Tag Manager -->
    <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
    new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
    j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
    'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
    })(window,document,'script','dataLayer','${GTM_ID}');</script>
    <!-- End Google Tag Manager -->
    <style>${GROWTH_CSS}</style>
  </head>
  <body>
    <div class="wrap">
      <header class="site">
        <a class="brand" href="/">Paid<span>App</span>Hunt</a>
        <nav>
          ${navHtml}
        </nav>
      </header>`;
}

function renderFooter(dataDate) {
  return `      <footer class="site-foot">
        <div class="links">
          <a href="/">3D Globe</a>
          <a href="/rankings/">Top 500 榜单</a>
          <a href="/ppp/">PPP 定价生成器</a>
          <a href="/pricing-benchmarks/">定价分位数基准</a>
          <a href="/vs/">对比与替代品</a>
          <a href="/paywall/">Paywall 索引</a>
          <a href="/teardown/">深度拆解</a>
          <a href="/daily/">每日日报</a>
          <a href="/rss/price-drops.xml">RSS 降价</a>
          <a href="/rss/movers.xml">RSS 异动</a>
          <a href="/api/v1/apps.json">Open API</a>
          <a href="/llms-full.txt">llms-full.txt</a>
          <a href="/about/">关于 / 免责</a>
          <a href="https://solocasebook.com/" target="_blank" rel="noopener">SoloCasebook 出海案例库</a>
          <a href="/submit">提交 App</a>
        </div>
        <p class="disclaimer-strong">${MANDATORY_DISCLAIMER}</p>
        <p>
          Data snapshot: ${escapeHtml(dataDate)} · CC BY 4.0 open dataset excerpts (cite PaidAppHunt &amp; link to https://paidapphunt.com/).
          Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. PaidAppHunt is an independent research project, not affiliated with Apple Inc.
        </p>
      </footer>
    </div>
  </body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Load source datasets
// ---------------------------------------------------------------------------

if (!fs.existsSync(GLOBAL_CHARTS_FILE)) {
  console.error(`build-growth: missing ${GLOBAL_CHARTS_FILE}`);
  process.exit(1);
}
if (!fs.existsSync(DIST_DIR)) {
  console.error('build-growth: dist/ not found — run vite build & build-static.mjs first');
  process.exit(1);
}

const snapshot = JSON.parse(fs.readFileSync(GLOBAL_CHARTS_FILE, 'utf8'));
const prevSnapshot = fs.existsSync(PREV_CHARTS_FILE)
  ? JSON.parse(fs.readFileSync(PREV_CHARTS_FILE, 'utf8'))
  : null;
const rankingsIndex = fs.existsSync(RANKINGS_INDEX_FILE)
  ? JSON.parse(fs.readFileSync(RANKINGS_INDEX_FILE, 'utf8'))
  : { genres: [] };
const tagsData = fs.existsSync(TAGS_FILE)
  ? JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8'))
  : { tags: [], teardownTags: {} };

const apps = snapshot.apps || {};
const markets = snapshot.markets || {};
const marketEntries = Object.entries(markets);
const dataDate = String(snapshot.fetchedDate || new Date().toISOString().slice(0, 10));
const prevDate = String(prevSnapshot?.fetchedDate || snapshot.previousDate || '');
const fxDate = String(snapshot.fxDate || dataDate);
const datasetMonth = dataDate.slice(0, 7);
const genres = Array.isArray(rankingsIndex.genres) ? rankingsIndex.genres : [];
const genreById = new Map(genres.map((g) => [String(g.id), g]));
const genreBySlug = new Map(genres.map((g) => [String(g.slug), g]));

// Load teardowns
const teardownDocs = (fs.existsSync(TEARDOWNS_DIR)
  ? fs.readdirSync(TEARDOWNS_DIR).filter((f) => f.toLowerCase().endsWith('.md')).sort()
  : []
).map((file) => {
  const slug = file.replace(/\.md$/i, '');
  const { data, body } = parseMarkdownFrontMatter(fs.readFileSync(path.join(TEARDOWNS_DIR, file), 'utf8'));
  const appId = String(data.app_id || '').replace(/\D/g, '');
  const linkedApp = appId ? apps[appId] : null;
  const genreId = String(data.genre || linkedApp?.genreId || '').trim();
  const realWordCount = String(body || '').replace(/\s+/g, '').length;
  return {
    slug,
    title: data.title || slug,
    appId,
    appName: data.app_name || linkedApp?.name || slug,
    developer: data.developer || linkedApp?.developer || '',
    genreId,
    date: data.date || dataDate,
    summary: data.summary || '',
    wordCount: realWordCount || Number(data.word_count) || 0,
    tags: Array.isArray(tagsData?.teardownTags?.[slug]) ? tagsData.teardownTags[slug] : [],
    body,
  };
}).sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

const teardownByAppId = new Map();
const teardownBySlug = new Map();
for (const td of teardownDocs) {
  teardownBySlug.set(td.slug, td);
  if (td.appId && !teardownByAppId.has(td.appId)) teardownByAppId.set(td.appId, td);
}

// Compute paid occurrences & per-app footprint across all 40 markets
const paidOccurrences = new Map();
const appFootprint = new Map(); // id -> Map(cc -> { rank, chartKey, price, usd, cur })
const appChartCounts = new Map(); // id -> { bestRank, bestMarket }

for (const [cc, market] of marketEntries) {
  const charts = market.charts || {};
  for (const [ck, rows] of Object.entries(charts)) {
    if (!ck.startsWith('paid:')) continue;
    for (const row of rows || []) {
      const id = String(row.id);
      paidOccurrences.set(id, (paidOccurrences.get(id) || 0) + 1);
      if (!appFootprint.has(id)) appFootprint.set(id, new Map());
      const fp = appFootprint.get(id);
      const prev = fp.get(cc);
      const rNum = Number(row.r);
      if (!prev || rNum < prev.rank) {
        fp.set(cc, { rank: rNum, chartKey: ck, price: row.p, usd: Number(row.usd), cur: row.cur || market.cur });
      }
      const bc = appChartCounts.get(id);
      if (!bc || rNum < bc.bestRank) {
        appChartCounts.set(id, { bestRank: rNum, bestMarket: cc });
      }
    }
  }
}

const topStaticAppIds = new Set(
  [...paidOccurrences.entries()]
    .filter(([id]) => apps[id])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_APP_PAGES_LIMIT)
    .map(([id]) => id),
);

const rankedTopApps = [...paidOccurrences.entries()]
  .filter(([id]) => apps[id])
  .map(([id, appearances]) => {
    const app = apps[id];
    const fp = appFootprint.get(id) || new Map();
    const usdVals = [...fp.values()].map((f) => f.usd).filter((v) => Number.isFinite(v) && v > 0);
    const bc = appChartCounts.get(id) || { bestRank: 999, bestMarket: 'us' };
    return {
      id,
      app,
      appearances,
      countryCount: fp.size,
      bestRank: bc.bestRank,
      bestMarket: bc.bestMarket,
      minUsd: usdVals.length ? Number(Math.min(...usdVals).toFixed(2)) : null,
      maxUsd: usdVals.length ? Number(Math.max(...usdVals).toFixed(2)) : null,
      footprint: fp,
      teardown: teardownByAppId.get(id) || null,
    };
  })
  .sort((a, b) => b.countryCount - a.countryCount || b.appearances - a.appearances || a.bestRank - b.bestRank || a.id.localeCompare(b.id));

function bestAppLink(id, fallbackCc = 'us') {
  if (topStaticAppIds.has(String(id))) return `${SITE_URL}/app/${id}/`;
  return `${SITE_URL}/rankings/${fallbackCc}/`;
}

// Track all new indexable URLs for sitemap merging
const newSitemapEntries = [];
const thinContentLogs = [];

function registerIndexable(urlPath, priority = '0.7', changefreq = 'daily') {
  newSitemapEntries.push({
    loc: `${SITE_URL}${urlPath}`,
    lastmod: dataDate,
    changefreq,
    priority,
  });
}

// ---------------------------------------------------------------------------
// 1. dist/data/diff-summary.json
// ---------------------------------------------------------------------------

const curPaidIds = new Set();
const curPaidBest = new Map();
for (const [cc, m] of marketEntries) {
  for (const [ck, rows] of Object.entries(m.charts || {})) {
    if (!ck.startsWith('paid:')) continue;
    for (const r of rows || []) {
      const id = String(r.id);
      curPaidIds.add(id);
      const prevBest = curPaidBest.get(id);
      if (!prevBest || Number(r.r) < prevBest.bestRank) {
        curPaidBest.set(id, {
          bestRank: Number(r.r),
          bestMarket: cc,
          price: r.p,
          cur: r.cur || m.cur,
          usd: Number(r.usd),
        });
      }
    }
  }
}

const prevPaidIds = new Set();
const prevPriceByMarket = new Map(); // `${cc}:${id}` -> { usd, p, cur }
const prevPaidAllRank = new Map(); // `${cc}:${id}` -> rank
if (prevSnapshot?.markets) {
  for (const [cc, pm] of Object.entries(prevSnapshot.markets)) {
    for (const [ck, rows] of Object.entries(pm.charts || {})) {
      if (!ck.startsWith('paid:')) continue;
      for (const r of rows || []) {
        const id = String(r.id);
        prevPaidIds.add(id);
        const key = `${cc}:${id}`;
        if (!prevPriceByMarket.has(key) && Number(r.usd) > 0) {
          prevPriceByMarket.set(key, { usd: Number(r.usd), p: String(r.p || '').trim(), cur: r.cur || pm.cur });
        }
        if (ck === 'paid:all') {
          prevPaidAllRank.set(key, Number(r.r));
        }
      }
    }
  }
}

const trueNewIds = prevSnapshot
  ? [...curPaidIds]
      .filter((id) => !prevPaidIds.has(id))
      .sort((a, b) => {
        const ra = curPaidBest.get(a)?.bestRank ?? 9999;
        const rb = curPaidBest.get(b)?.bestRank ?? 9999;
        return ra - rb || a.localeCompare(b);
      })
  : [];

const trueNewApps = trueNewIds.slice(0, 60).map((id) => {
  const app = apps[id];
  const best = curPaidBest.get(id);
  const fp = appFootprint.get(id);
  return {
    id,
    name: app?.name || `App ${id}`,
    developer: app?.developer || '',
    genreId: app?.genreId || '',
    genreName: app?.genreName || '',
    bestRank: best?.bestRank ?? null,
    bestMarket: best?.bestMarket ?? 'us',
    price: best?.price || '',
    cur: best?.cur || '',
    usd: best?.usd || null,
    countryCount: fp ? fp.size : 1,
  };
});

// Price drops & rises — require ACTUAL local price string change to filter FX noise!
const dropCandidates = new Map(); // id -> best entry (preferring US)
const riseCandidates = new Map();
if (prevSnapshot) {
  for (const [cc, m] of marketEntries) {
    if (!PRICE_DIFF_MARKETS.has(cc)) continue;
    for (const [ck, rows] of Object.entries(m.charts || {})) {
      if (!ck.startsWith('paid:')) continue;
      for (const r of rows || []) {
        const id = String(r.id);
        const key = `${cc}:${id}`;
        const prev = prevPriceByMarket.get(key);
        const newUsd = Number(r.usd);
        const curPriceStr = String(r.p || '').trim();
        if (!prev || prev.usd <= 0 || newUsd <= 0) continue;
        if (prev.p === curPriceStr) continue; // Ignore FX-only drift!
        const ratio = (newUsd - prev.usd) / prev.usd;
        if (Math.abs(ratio) < 0.05 || Math.abs(newUsd - prev.usd) < 0.05) continue;

        const app = apps[id];
        if (ratio < 0) {
          const dropPct = Number((((prev.usd - newUsd) / prev.usd) * 100).toFixed(1));
          const candidate = {
            id,
            name: app?.name || `App ${id}`,
            oldUsd: Number(prev.usd.toFixed(2)),
            newUsd: Number(newUsd.toFixed(2)),
            dropPct,
            cc,
            oldPrice: formatLocalPrice(prev.p, prev.cur),
            newPrice: formatLocalPrice(curPriceStr, r.cur || m.cur),
            cur: r.cur || m.cur,
            genreId: app?.genreId || '',
            rank: Number(r.r),
          };
          const existing = dropCandidates.get(id);
          if (!existing || (cc === 'us' && existing.cc !== 'us') || (cc === existing.cc && dropPct > existing.dropPct)) {
            dropCandidates.set(id, candidate);
          }
        } else {
          const risePct = Number((((newUsd - prev.usd) / prev.usd) * 100).toFixed(1));
          const candidate = {
            id,
            name: app?.name || `App ${id}`,
            oldUsd: Number(prev.usd.toFixed(2)),
            newUsd: Number(newUsd.toFixed(2)),
            risePct,
            cc,
            oldPrice: formatLocalPrice(prev.p, prev.cur),
            newPrice: formatLocalPrice(curPriceStr, r.cur || m.cur),
            cur: r.cur || m.cur,
            genreId: app?.genreId || '',
            rank: Number(r.r),
          };
          const existing = riseCandidates.get(id);
          if (!existing || (cc === 'us' && existing.cc !== 'us') || (cc === existing.cc && risePct > existing.risePct)) {
            riseCandidates.set(id, candidate);
          }
        }
      }
    }
  }
}

const priceDrops = [...dropCandidates.values()].sort(
  (a, b) => (a.cc === 'us' ? -1 : 1) - (b.cc === 'us' ? -1 : 1) || b.dropPct - a.dropPct || a.rank - b.rank,
);
const priceRises = [...riseCandidates.values()].sort(
  (a, b) => (a.cc === 'us' ? -1 : 1) - (b.cc === 'us' ? -1 : 1) || b.risePct - a.risePct || a.rank - b.rank,
);

// Top 40 paid:all rank climbers (prevRank - curRank >= 5), deduplicated by app id
const moverMap = new Map();
if (prevSnapshot) {
  for (const [cc, m] of marketEntries) {
    for (const r of m.charts?.['paid:all'] || []) {
      const id = String(r.id);
      const pr = prevPaidAllRank.get(`${cc}:${id}`);
      const cr = Number(r.r);
      if (!pr || pr - cr < 5) continue;
      const delta = pr - cr;
      const existing = moverMap.get(id);
      if (!existing || delta > existing.delta) {
        const app = apps[id];
        moverMap.set(id, {
          id,
          name: app?.name || `App ${id}`,
          developer: app?.developer || '',
          cc,
          countryName: m.en || cc.toUpperCase(),
          prevRank: pr,
          curRank: cr,
          delta,
          price: formatLocalPrice(r.p, r.cur || m.cur),
          cur: r.cur || m.cur,
          usd: Number(r.usd) || null,
          genreId: app?.genreId || '',
        });
      }
    }
  }
}
const movers = [...moverMap.values()]
  .sort((a, b) => b.delta - a.delta || a.curRank - b.curRank)
  .slice(0, 40);

const diffSummary = {
  schemaVersion: 1,
  dataDate,
  prevDate,
  generatedAt: new Date().toISOString(),
  marketsCompared: marketEntries.length,
  trueNewCount: trueNewIds.length,
  trueNewIds,
  trueNewApps,
  priceDrops,
  priceRises,
  movers,
};
writeFileEnsureDir(path.join(DIST_DIR, 'data/diff-summary.json'), `${JSON.stringify(diffSummary, null, 2)}\n`);

// ---------------------------------------------------------------------------
// 2. Static RSS 2.0 Feeds
// ---------------------------------------------------------------------------

const pubDateRfc = toRfc822(dataDate);

const priceDropItemsXml = priceDrops.length > 0
  ? priceDrops.slice(0, 60).map((d) => {
      const link = bestAppLink(d.id, d.cc);
      const title = `${d.name} (${d.cc.toUpperCase()}) dropped ${d.dropPct}%: ${d.oldPrice} → ${d.newPrice}`;
      const desc = `Verified storefront price drop on ${dataDate} (vs ${prevDate || 'previous snapshot'}): ${d.name} in ${d.cc.toUpperCase()} moved from ${d.oldPrice} (~$${d.oldUsd.toFixed(2)}) to ${d.newPrice} (~$${d.newUsd.toFixed(2)}), down ${d.dropPct}%. Rank #${d.rank}. Public storefront list prices only; excludes tax/FX fees.`;
      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="false">paidapphunt-drop-${escapeXml(dataDate)}-${escapeXml(d.cc)}-${escapeXml(d.id)}</guid>
      <pubDate>${pubDateRfc}</pubDate>
      <category>Price Drop</category>
      <description>${escapeXml(desc)}</description>
    </item>`;
    }).join('\n')
  : `    <item>
      <title>No verified price drops detected — ${escapeXml(dataDate)}</title>
      <link>${SITE_URL}/rankings/</link>
      <guid isPermaLink="false">paidapphunt-drop-empty-${escapeXml(dataDate)}</guid>
      <pubDate>${pubDateRfc}</pubDate>
      <description>${escapeXml(`No verified local-currency storefront price drops (>= 5% and >= $0.05 with changed local price string) were observed between ${prevDate || 'previous snapshot'} and ${dataDate} across tracked major App Store markets.`)}</description>
    </item>`;

const priceDropsRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>PaidAppHunt — Verified iOS Paid App Price Drops</title>
    <link>${SITE_URL}/rankings/</link>
    <atom:link href="${SITE_URL}/rss/price-drops.xml" rel="self" type="application/rss+xml" />
    <description>${escapeXml(priceDrops.length > 0 ? `Daily verified Apple App Store paid app price drops (${dataDate} vs ${prevDate}). Public storefront list prices only.` : `Daily verified Apple App Store paid app price drops (${dataDate} vs ${prevDate}). 0 verified drops today; check back tomorrow.`)}</description>
    <language>en-us</language>
    <lastBuildDate>${pubDateRfc}</lastBuildDate>
${priceDropItemsXml}
  </channel>
</rss>
`;
writeFileEnsureDir(path.join(DIST_DIR, 'rss/price-drops.xml'), priceDropsRss);

const moverItems = [
  ...trueNewApps.slice(0, 30).map((app) => ({
    kind: 'New Entrant',
    title: `[NEW] ${app.name} entered ${app.bestMarket.toUpperCase()} paid chart at #${app.bestRank}`,
    link: bestAppLink(app.id, app.bestMarket),
    guid: `paidapphunt-new-${dataDate}-${app.id}`,
    desc: `${app.name}${app.developer ? ` by ${app.developer}` : ''} is completely new across all 40 paid:* charts on ${dataDate} (absent from ${prevDate || 'previous snapshot'}). Best rank: #${app.bestRank} in ${app.bestMarket.toUpperCase()}, ${app.countryCount} market(s), ${app.price || formatUsd(app.usd)}.`,
  })),
  ...movers.map((m) => ({
    kind: 'Chart Climber',
    title: `[+${m.delta}] ${m.name} jumped #${m.prevRank} → #${m.curRank} in ${m.cc.toUpperCase()}`,
    link: bestAppLink(m.id, m.cc),
    guid: `paidapphunt-mover-${dataDate}-${m.cc}-${m.id}`,
    desc: `${m.name} climbed ${m.delta} spots on ${m.countryName} paid:all (#${m.prevRank} → #${m.curRank}) between ${prevDate || 'previous snapshot'} and ${dataDate}. Observed price: ${m.price}.`,
  })),
];

const moversRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>PaidAppHunt — Paid iOS Chart Movers &amp; New Entrants</title>
    <link>${SITE_URL}/daily/</link>
    <atom:link href="${SITE_URL}/rss/movers.xml" rel="self" type="application/rss+xml" />
    <description>${escapeXml(`Top paid:all rank climbers and brand-new paid:* entrants across 40 App Store markets (${dataDate} vs ${prevDate}).`)}</description>
    <language>en-us</language>
    <lastBuildDate>${pubDateRfc}</lastBuildDate>
${moverItems.map((it) => `    <item>
      <title>${escapeXml(it.title)}</title>
      <link>${escapeXml(it.link)}</link>
      <guid isPermaLink="false">${escapeXml(it.guid)}</guid>
      <pubDate>${pubDateRfc}</pubDate>
      <category>${escapeXml(it.kind)}</category>
      <description>${escapeXml(it.desc)}</description>
    </item>`).join('\n')}
  </channel>
</rss>
`;
writeFileEnsureDir(path.join(DIST_DIR, 'rss/movers.xml'), moversRss);

// ---------------------------------------------------------------------------
// 3. Derive 40-Market FX Rates & Category Quantiles (REAL snapshot data!)
// ---------------------------------------------------------------------------

const marketStats = {}; // cc -> { code, en, zh, cur, region, fxPerUsd, overallMedianUsd, overallP25, overallP75, sampleSize, pppRatio }
const categoryBenchmarks = {}; // genreId -> { id, slug, name, zh, markets: { cc: { cur, n, p25, median, p75, localMedian } } }

const fxByMarket = new Map();
const overallUsdByMarket = new Map();
const catUsdMap = new Map(); // `${genreId}:${cc}` -> number[]

for (const [cc, m] of marketEntries) {
  const cur = String(m.cur || STOREFRONT_CURRENCY[cc] || 'USD').toUpperCase();
  const ratios = [];
  const allUsd = [];
  for (const [ck, rows] of Object.entries(m.charts || {})) {
    if (!ck.startsWith('paid:')) continue;
    const gId = ck.slice('paid:'.length);
    for (const r of rows || []) {
      const u = Number(r.usd);
      if (Number.isFinite(u) && u > 0) {
        if (ck === 'paid:all') allUsd.push(u);
        if (gId !== 'all') {
          const k = `${gId}:${cc}`;
          if (!catUsdMap.has(k)) catUsdMap.set(k, []);
          catUsdMap.get(k).push(u);
        }
        if (cur === 'USD') {
          ratios.push(1.0);
        } else {
          const localNum = parseLocalPriceNumber(r.p, r.cur || cur);
          if (localNum && localNum > 0) {
            const implied = localNum / u;
            if (implied > 0 && Number.isFinite(implied)) ratios.push(implied);
          }
        }
      }
    }
  }
  const fx = cur === 'USD' ? 1.0 : (median(ratios) || 1.0);
  fxByMarket.set(cc, Number(fx.toFixed(cur === 'JPY' || cur === 'KRW' || cur === 'IDR' || cur === 'VND' || cur === 'CLP' || cur === 'COP' ? 2 : 4)));
  overallUsdByMarket.set(cc, allUsd.sort((a, b) => a - b));
}

const usOverallMedian = quantile(overallUsdByMarket.get('us') || [], 0.5) || 4.99;

for (const [cc, m] of marketEntries) {
  const cur = String(m.cur || STOREFRONT_CURRENCY[cc] || 'USD').toUpperCase();
  const sorted = overallUsdByMarket.get(cc) || [];
  const med = quantile(sorted, 0.5) || usOverallMedian;
  const fx = fxByMarket.get(cc) || 1.0;
  marketStats[cc] = {
    code: cc,
    en: m.en || cc.toUpperCase(),
    zh: m.zh || m.en || cc.toUpperCase(),
    cur,
    region: m.region || '',
    fxPerUsd: fx,
    overallP25: quantile(sorted, 0.25),
    overallMedianUsd: med,
    overallP75: quantile(sorted, 0.75),
    sampleSize: sorted.length,
    pppRatio: Number((med / usOverallMedian).toFixed(3)),
  };
}

for (const g of genres) {
  const gId = String(g.id);
  const perMkt = {};
  for (const [cc, m] of marketEntries) {
    const vals = (catUsdMap.get(`${gId}:${cc}`) || []).slice().sort((a, b) => a - b);
    const med = quantile(vals, 0.5);
    const fx = fxByMarket.get(cc) || 1;
    const cur = marketStats[cc]?.cur || m.cur || 'USD';
    perMkt[cc] = {
      cur,
      n: vals.length,
      p25: quantile(vals, 0.25),
      median: med,
      p75: quantile(vals, 0.75),
      localMedian: med !== null ? roundSuggestedLocal(med * fx, cur) : null,
    };
  }
  categoryBenchmarks[gId] = {
    id: gId,
    slug: g.slug,
    name: g.name,
    zh: g.zh,
    markets: perMkt,
  };
}

// US Top 20 paid median per genreId (exact match with build-static.mjs PAH-R10)
const usTop20Median = new Map();
for (const g of genres) {
  const rows = markets.us?.charts?.[`paid:${g.id}`] || [];
  const prices = rows
    .filter((r) => Number(r.r) <= 20 && String(r.cur || '').toUpperCase() === 'USD' && Number(r.usd) > 0)
    .map((r) => Number(r.usd));
  const med = median(prices);
  if (med !== null && prices.length >= 3) {
    usTop20Median.set(String(g.id), { medianUsd: med, n: prices.length });
  }
}

// Compute Top 20 outlier/inverted paid apps per category (real cross-market spread!)
const categoryOutliers = {};
for (const g of genres) {
  const gId = String(g.id);
  const list = [];
  for (const item of rankedTopApps) {
    if (String(item.app.genreId) !== gId) continue;
    if (item.countryCount < 5 || !item.minUsd || !item.maxUsd || item.minUsd <= 0) continue;
    const usFp = item.footprint.get('us');
    const spreadRatio = item.maxUsd / item.minUsd;
    if (spreadRatio < 1.18) continue;
    // Find min & max market
    let minCc = '';
    let minObj = null;
    let maxCc = '';
    let maxObj = null;
    for (const [cc, fp] of item.footprint.entries()) {
      if (!Number.isFinite(fp.usd) || fp.usd <= 0) continue;
      if (!minObj || fp.usd < minObj.usd) { minObj = fp; minCc = cc; }
      if (!maxObj || fp.usd > maxObj.usd) { maxObj = fp; maxCc = cc; }
    }
    if (!minObj || !maxObj) continue;
    list.push({
      id: item.id,
      name: item.app.name,
      icon: item.app.icon || '',
      developer: item.app.developer || '',
      countryCount: item.countryCount,
      usUsd: usFp?.usd || item.app.usPrice || null,
      minCc,
      minLocal: formatLocalPrice(minObj.price, minObj.cur),
      minUsd: Number(minObj.usd.toFixed(2)),
      maxCc,
      maxLocal: formatLocalPrice(maxObj.price, maxObj.cur),
      maxUsd: Number(maxObj.usd.toFixed(2)),
      spreadPct: Number((((maxObj.usd - minObj.usd) / minObj.usd) * 100).toFixed(1)),
      spreadRatio: Number(spreadRatio.toFixed(2)),
    });
  }
  categoryOutliers[gId] = list
    .sort((a, b) => b.spreadRatio - a.spreadRatio || b.countryCount - a.countryCount)
    .slice(0, 20);
}

// ---------------------------------------------------------------------------
// 4. PPP Pricing Generator (/ppp/, /ppp/<cat>/, /ppp/app/<id>/) + Benchmarks
// ---------------------------------------------------------------------------

const orderedMarketCodes = marketEntries
  .map(([cc]) => cc)
  .sort((a, b) => {
    const ai = MAJOR_BENCHMARK_MARKETS.indexOf(a);
    const bi = MAJOR_BENCHMARK_MARKETS.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });

const pppEmbeddedData = {
  dataDate,
  fxDate,
  usOverallMedian,
  markets: orderedMarketCodes.map((cc) => marketStats[cc]),
  currencyMeta: CURRENCY_FORMAT_META,
  genres: genres.map((g) => ({
    id: String(g.id),
    slug: g.slug,
    name: g.name,
    zh: g.zh,
    usMedian: categoryBenchmarks[String(g.id)]?.markets?.us?.median || usOverallMedian,
    mktMedians: Object.fromEntries(
      orderedMarketCodes.map((cc) => {
        const bm = categoryBenchmarks[String(g.id)]?.markets?.[cc];
        return [cc, [bm?.median ?? null, bm?.n ?? 0, bm?.p25 ?? null, bm?.p75 ?? null]];
      }),
    ),
  })),
  outliers: categoryOutliers,
};

function renderPppRowsSsr(defaultUsd, genreId) {
  const usCatMed = genreId === 'all'
    ? usOverallMedian
    : (categoryBenchmarks[genreId]?.markets?.us?.median || usOverallMedian);
  return orderedMarketCodes.map((cc) => {
    const ms = marketStats[cc];
    const catBm = genreId === 'all' ? null : categoryBenchmarks[genreId]?.markets?.[cc];
    const obsMed = catBm && catBm.n >= 5 && catBm.median ? catBm.median : ms.overallMedianUsd;
    const obsN = catBm ? catBm.n : ms.sampleSize;
    const rawRatio = usCatMed > 0 ? obsMed / usCatMed : ms.pppRatio;
    const clampedRatio = Math.max(0.45, Math.min(1.35, rawRatio));
    const suggestedLocal = roundSuggestedLocal(defaultUsd * clampedRatio * ms.fxPerUsd, ms.cur);
    const suggestedUsd = suggestedLocal / ms.fxPerUsd;
    const devPct = Math.round(((suggestedUsd - obsMed) / obsMed) * 100);
    const badgeCls = devPct > 15 ? 'over' : devPct < -15 ? 'under' : 'ok';
    const badgeLabel = devPct > 15 ? `溢价 +${devPct}%` : devPct < -15 ? `倒挂 ${devPct}%` : `对齐 ${devPct >= 0 ? '+' : ''}${devPct}%`;
    return `              <tr>
                <td><a href="/rankings/${cc}/">${escapeHtml(ms.zh)}</a> <span style="color:var(--fg-subtle);font-size:11px;">${cc.toUpperCase()} · ${ms.cur}</span></td>
                <td class="num price">${escapeHtml(formatCurrencyAmount(suggestedLocal, ms.cur))}</td>
                <td class="num">$${suggestedUsd.toFixed(2)}</td>
                <td class="num">$${obsMed.toFixed(2)} <span style="color:var(--fg-subtle);font-size:11px;">(n=${obsN})</span></td>
                <td class="num">${clampedRatio.toFixed(2)}×</td>
                <td><span class="badge ${badgeCls}">${badgeLabel}</span></td>
              </tr>`;
  }).join('\n');
}

function renderOutlierRowsSsr(genreId) {
  const rows = categoryOutliers[genreId] || [];
  if (!rows.length) {
    return `<tr><td colspan="5" style="color:var(--fg-subtle);">当前分类暂无满足 ≥5 国且跨区价差 ≥18% 的观测样本。</td></tr>`;
  }
  return rows.map((r) => {
    const href = topStaticAppIds.has(r.id) ? `/app/${r.id}/` : appStoreLink(r.id);
    const img = renderAppIconHtml(r.icon, r.name, 34, 8);
    return `              <tr>
                <td><div class="app-cell">${img}<div><a href="${href}">${escapeHtml(r.name)}</a><div class="dev">${escapeHtml(r.developer)} · ${r.countryCount} 国</div></div></div></td>
                <td class="num">${r.usUsd ? `$${r.usUsd.toFixed(2)}` : '—'}</td>
                <td class="num">${escapeHtml(r.minLocal)} <span style="color:var(--fg-subtle);font-size:11px;">${r.minCc.toUpperCase()} · $${r.minUsd.toFixed(2)}</span></td>
                <td class="num">${escapeHtml(r.maxLocal)} <span style="color:var(--fg-subtle);font-size:11px;">${r.maxCc.toUpperCase()} · $${r.maxUsd.toFixed(2)}</span></td>
                <td class="num"><span class="badge ${r.spreadPct >= 60 ? 'over' : 'under'}">${r.spreadRatio}× (+${r.spreadPct}%)</span></td>
              </tr>`;
  }).join('\n');
}

function renderPppPage({ slug, genreObj }) {
  const isRoot = !genreObj;
  const gId = genreObj ? String(genreObj.id) : 'productivity';
  const canonicalPath = isRoot ? '/ppp/' : `/ppp/${slug}/`;
  const defaultUsd = isRoot ? 4.99 : Number((categoryBenchmarks[gId]?.markets?.us?.median || 4.99).toFixed(2));
  const title = isRoot
    ? '全球 App Store PPP 定价生成器（40 国实时快照）· PaidAppHunt'
    : `${genreObj.zh} (${genreObj.name}) 40 国 App Store PPP 定价生成器与价差榜 · PaidAppHunt`;
  const description = isRoot
    ? `基于 ${dataDate} 40 国 Apple App Store 公开付费榜快照（汇率基准 ${fxDate}），输入美区 USD 定价与品类，一键生成 40 国本地化建议价、观测中位数基准、PPP 偏差徽章并导出 CSV。`
    : `基于 ${dataDate} ${genreObj.zh}（${genreObj.name}）付费榜真实快照，生成 40 国本地化建议价、P25/中位数/P75 基准与 Top 20 跨区价差/倒挂 App。`;

  const catChips = [
    `<a class="chip${isRoot ? ' active' : ''}" href="/ppp/">全部 / 工具首页</a>`,
    ...genres.map((g) => `<a class="chip${!isRoot && g.slug === slug ? ' active' : ''}" href="/ppp/${g.slug}/">${escapeHtml(g.zh)}</a>`),
  ].join('\n        ');

  const topPppAppLinks = rankedTopApps.slice(0, 12).map((item) =>
    `<a class="chip" href="/ppp/app/${item.id}/">${escapeHtml(clampText(item.app.name, 22))} (${item.countryCount}国)</a>`,
  ).join('\n        ');

  const faqItems = [
    {
      q: 'PPP 建议价是怎么计算的？',
      a: `采用公开 App Store 快照（${dataDate}）的品类观测中位数与美区中位数之比（限定在 0.45×–1.35× 合理区间），乘以目标美区 USD 价格和各市场快照隐含汇率（${fxDate}），再按各币种常见心理价位取整。`,
    },
    {
      q: '为什么部分市场会出现“倒挂”或“溢价”徽章？',
      a: '当你的定价（或某款 App 的实际标价）相对该市场同品类观测中位数高于 +15% 时标记为红色溢价，处于 -15% 至 +15% 之间为绿色对齐，低于 -15% 则标记为蓝色倒挂/偏低。',
    },
    {
      q: '这些价格包含增值税（VAT）或换汇手续费吗？',
      a: `不包含。${MANDATORY_DISCLAIMER}`,
    },
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: title,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        url: `${SITE_URL}${canonicalPath}`,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        description,
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqItems.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'PPP 定价生成器', item: `${SITE_URL}/ppp/` },
          ...(genreObj ? [{ '@type': 'ListItem', position: 3, name: genreObj.zh, item: `${SITE_URL}${canonicalPath}` }] : []),
        ],
      },
    ],
  };

  const html = `${renderHead({ title, description, canonicalPath, jsonLd, activeNav: 'ppp' })}
      <div class="crumb"><a href="/">首页</a> / <a href="/ppp/">PPP 定价生成器</a>${genreObj ? ` / ${escapeHtml(genreObj.zh)}` : ''}</div>
      <h1>${isRoot ? '全球 40 国 App Store PPP 定价生成器' : `${escapeHtml(genreObj.zh)} · 40 国 PPP 定价与价差基准`}</h1>
      <p class="subtitle">${escapeHtml(description)}</p>
      <p class="meta-line">数据快照：${escapeHtml(dataDate)} · 汇率基准：${escapeHtml(fxDate)} · <a href="/pricing-benchmarks/">查看 14 品类 × 10 大市场 P25/中位数/P75 基准表 →</a></p>

      <div class="chips">${catChips}</div>

      <section class="panel" aria-label="PPP Pricing Calculator">
        <div class="controls">
          <div class="field">
            <label for="ppp-price">美区基准价 (USD)</label>
            <input id="ppp-price" type="number" min="0.49" max="999.99" step="0.50" value="${defaultUsd.toFixed(2)}" />
          </div>
          <div class="field">
            <label for="ppp-cat">品类 (14 Genres)</label>
            <select id="ppp-cat">
              ${genres.map((g) => `<option value="${g.slug}"${g.id === gId ? ' selected' : ''}>${escapeHtml(g.zh)} (${escapeHtml(g.name)})</option>`).join('\n              ')}
            </select>
          </div>
          <div class="field">
            <label for="ppp-mode">折算模式</label>
            <select id="ppp-mode">
              <option value="ppp" selected>PPP 市场中位数对齐</option>
              <option value="fx">纯汇率换算 (Pure FX)</option>
            </select>
          </div>
          <button class="btn primary" id="ppp-export" type="button">导出 CSV</button>
          <button class="btn" id="ppp-share" type="button">复制分享链接</button>
          <span id="ppp-toast" class="toast" aria-live="polite"></span>
        </div>
        <p class="meta-line" id="ppp-summary" style="margin:12px 0 0;">当前参数：美区 $${defaultUsd.toFixed(2)} · ${escapeHtml(genreById.get(gId)?.zh || '效率')} · 数据源 40 国公开 paid:* 快照（无外部 CDN）</p>
      </section>

      <div class="notice">
        <strong>口径说明：</strong>红徽章 = 相对该国同品类观测中位数溢价 &gt;15%；绿徽章 = 对齐（-15% ~ +15%）；蓝徽章 = 倒挂/偏低 &lt;-15%。${MANDATORY_DISCLAIMER}
      </div>

      <h2>40 国建议本地售价与市场观测基准</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>国家/地区</th>
              <th class="num">建议本地价</th>
              <th class="num">折合 USD</th>
              <th class="num">观测中位数 (样本量)</th>
              <th class="num">PPP 系数</th>
              <th>偏差徽章</th>
            </tr>
          </thead>
          <tbody id="ppp-tbody">
${renderPppRowsSsr(defaultUsd, gId)}
          </tbody>
        </table>
      </div>

      <h2 id="outliers-heading">${escapeHtml(genreById.get(gId)?.zh || '效率')} · Top 20 跨区价差 / 倒挂付费 App</h2>
      <p class="meta-line">筛选条件：≥5 个市场同时上榜，且最高区/最低区 USD 等价差 ≥18%。点击 App 查看详情页或 App Store。</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>App</th>
              <th class="num">美区 USD</th>
              <th class="num">最低观测区</th>
              <th class="num">最高观测区</th>
              <th class="num">最大价差</th>
            </tr>
          </thead>
          <tbody id="outlier-tbody">
${renderOutlierRowsSsr(gId)}
          </tbody>
        </table>
      </div>

      <h2>热门跨国 App 独立 PPP 透视</h2>
      <div class="chips">${topPppAppLinks}</div>

      <section class="faq">
        <h2>常见问题 (FAQ)</h2>
        ${faqItems.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n        ')}
      </section>

      <script id="ppp-data" type="application/json">${serializeInlineJson(pppEmbeddedData)}</script>
      <script>
      (function () {
        var DATA = JSON.parse(document.getElementById('ppp-data').textContent);
        var priceInput = document.getElementById('ppp-price');
        var catSelect = document.getElementById('ppp-cat');
        var modeSelect = document.getElementById('ppp-mode');
        var tbody = document.getElementById('ppp-tbody');
        var outlierTbody = document.getElementById('outlier-tbody');
        var outliersHeading = document.getElementById('outliers-heading');
        var summary = document.getElementById('ppp-summary');
        var toast = document.getElementById('ppp-toast');
        var topSet = new Set(${serializeInlineJson([...topStaticAppIds])});

        function esc(s) {
          return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c];
          });
        }

        function roundLocal(raw, cur) {
          var n = Math.max(0.49, Number(raw) || 0);
          var meta = DATA.currencyMeta[cur] || { decimals: 2, round: '99' };
          switch (meta.round) {
            case '99': return Math.max(0.99, Math.round(n) - 0.01);
            case '98': return Math.max(0.98, Math.round(n) - 0.02);
            case '90': return Math.max(0.90, Math.round(n) - 0.10);
            case '00': return Math.max(1.00, Math.round(n));
            case 'int': return Math.max(1, Math.round(n));
            case 'int0': return Math.max(10, Math.round(n / 10) * 10);
            case 'int9': return Math.max(9, Math.round(n / 10) * 10 - 1);
            case 'hundred': return Math.max(100, Math.round(n / 100) * 100);
            case 'hundred90': return Math.max(990, Math.round(n / 1000) * 1000 - 10);
            case 'thousand': return Math.max(1000, Math.round(n / 1000) * 1000);
            case 'thousand900': return Math.max(900, Math.round(n / 1000) * 1000 - 100);
            default: return Number(n.toFixed(2));
          }
        }

        function fmt(amount, cur) {
          var meta = DATA.currencyMeta[cur] || { symbol: cur + ' ', prefix: true, decimals: 2 };
          var s = Number(amount).toLocaleString('en-US', { minimumFractionDigits: meta.decimals, maximumFractionDigits: meta.decimals });
          return meta.prefix ? meta.symbol + s : s + (meta.suffix || '');
        }

        function getGenreBySlug(slug) {
          return DATA.genres.find(function (g) { return g.slug === slug; }) || DATA.genres[0];
        }

        function computeRows() {
          var usd = Math.max(0.49, Math.min(999.99, Number(priceInput.value) || 4.99));
          var genre = getGenreBySlug(catSelect.value);
          var mode = modeSelect.value;
          var usCatMed = genre.usMedian || DATA.usOverallMedian || 4.99;
          return {
            usd: usd,
            genre: genre,
            mode: mode,
            rows: DATA.markets.map(function (ms) {
              var bm = genre.mktMedians[ms.code] || [null, 0, null, null];
              var obsMed = (bm[1] >= 5 && bm[0]) ? bm[0] : ms.overallMedianUsd;
              var obsN = bm[1] || ms.sampleSize;
              var rawRatio = usCatMed > 0 ? obsMed / usCatMed : ms.pppRatio;
              var ratio = mode === 'fx' ? 1.0 : Math.max(0.45, Math.min(1.35, rawRatio));
              var suggestedLocal = roundLocal(usd * ratio * ms.fxPerUsd, ms.cur);
              var suggestedUsd = suggestedLocal / ms.fxPerUsd;
              var devPct = Math.round(((suggestedUsd - obsMed) / obsMed) * 100);
              return { ms: ms, suggestedLocal: suggestedLocal, suggestedUsd: suggestedUsd, obsMed: obsMed, obsN: obsN, ratio: ratio, devPct: devPct };
            }),
          };
        }

        function render() {
          var res = computeRows();
          tbody.innerHTML = res.rows.map(function (r) {
            var bCls = r.devPct > 15 ? 'over' : r.devPct < -15 ? 'under' : 'ok';
            var bLbl = r.devPct > 15 ? '溢价 +' + r.devPct + '%' : r.devPct < -15 ? '倒挂 ' + r.devPct + '%' : '对齐 ' + (r.devPct >= 0 ? '+' : '') + r.devPct + '%';
            return '<tr>' +
              '<td><a href="/rankings/' + r.ms.code + '/">' + esc(r.ms.zh) + '</a> <span style="color:var(--fg-subtle);font-size:11px;">' + r.ms.code.toUpperCase() + ' · ' + r.ms.cur + '</span></td>' +
              '<td class="num price">' + esc(fmt(r.suggestedLocal, r.ms.cur)) + '</td>' +
              '<td class="num">$' + r.suggestedUsd.toFixed(2) + '</td>' +
              '<td class="num">$' + r.obsMed.toFixed(2) + ' <span style="color:var(--fg-subtle);font-size:11px;">(n=' + r.obsN + ')</span></td>' +
              '<td class="num">' + r.ratio.toFixed(2) + '×</td>' +
              '<td><span class="badge ' + bCls + '">' + bLbl + '</span></td>' +
            '</tr>';
          }).join('');

          var outs = DATA.outliers[res.genre.id] || [];
          outliersHeading.textContent = res.genre.zh + ' · Top 20 跨区价差 / 倒挂付费 App';
          outlierTbody.innerHTML = outs.length ? outs.map(function (o) {
            var href = topSet.has(o.id) ? '/app/' + o.id + '/' : 'https://apps.apple.com/app/id' + o.id;
            var img = o.icon ? '<img src="' + esc(o.icon) + '" alt="" width="34" height="34" loading="lazy" decoding="async" referrerpolicy="no-referrer" />' : '';
            return '<tr>' +
              '<td><div class="app-cell">' + img + '<div><a href="' + href + '">' + esc(o.name) + '</a><div class="dev">' + esc(o.developer) + ' · ' + o.countryCount + ' 国</div></div></div></td>' +
              '<td class="num">' + (o.usUsd ? '$' + o.usUsd.toFixed(2) : '—') + '</td>' +
              '<td class="num">' + esc(o.minLocal) + ' <span style="color:var(--fg-subtle);font-size:11px;">' + o.minCc.toUpperCase() + ' · $' + o.minUsd.toFixed(2) + '</span></td>' +
              '<td class="num">' + esc(o.maxLocal) + ' <span style="color:var(--fg-subtle);font-size:11px;">' + o.maxCc.toUpperCase() + ' · $' + o.maxUsd.toFixed(2) + '</span></td>' +
              '<td class="num"><span class="badge ' + (o.spreadPct >= 60 ? 'over' : 'under') + '">' + o.spreadRatio + '× (+' + o.spreadPct + '%)</span></td>' +
            '</tr>';
          }).join('') : '<tr><td colspan="5" style="color:var(--fg-subtle);">当前分类暂无满足 ≥5 国且跨区价差 ≥18% 的观测样本。</td></tr>';

          summary.textContent = '当前参数：美区 $' + res.usd.toFixed(2) + ' · ' + res.genre.zh + ' · ' + (res.mode === 'fx' ? '纯汇率换算' : 'PPP 中位数对齐') + ' · 快照 ' + DATA.dataDate;

          try {
            var u = new URL(location.href);
            u.searchParams.set('price', res.usd.toFixed(2));
            u.searchParams.set('cat', res.genre.slug);
            if (res.mode === 'fx') u.searchParams.set('mode', 'fx'); else u.searchParams.delete('mode');
            history.replaceState(null, '', u.pathname + u.search);
          } catch (e) {}
        }

        // Hydrate from URL query params
        try {
          var qs = new URLSearchParams(location.search);
          if (qs.get('price')) priceInput.value = Number(qs.get('price')).toFixed(2);
          if (qs.get('cat') && DATA.genres.some(function (g) { return g.slug === qs.get('cat'); })) catSelect.value = qs.get('cat');
          if (qs.get('mode') === 'fx') modeSelect.value = 'fx';
        } catch (e) {}

        priceInput.addEventListener('input', render);
        catSelect.addEventListener('change', render);
        modeSelect.addEventListener('change', render);

        document.getElementById('ppp-share').addEventListener('click', function () {
          var url = location.href;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
              toast.textContent = '已复制链接';
              setTimeout(function () { toast.textContent = ''; }, 2400);
            });
          } else {
            prompt('复制分享链接：', url);
          }
        });

        document.getElementById('ppp-export').addEventListener('click', function () {
          var res = computeRows();
          var lines = ['country_code,country_zh,currency,suggested_local,suggested_usd,observed_median_usd,sample_size,ppp_ratio,deviation_pct,snapshot_date,fx_date'];
          res.rows.forEach(function (r) {
            lines.push([
              r.ms.code.toUpperCase(),
              '"' + r.ms.zh.replace(/"/g, '""') + '"',
              r.ms.cur,
              r.suggestedLocal,
              r.suggestedUsd.toFixed(2),
              r.obsMed.toFixed(2),
              r.obsN,
              r.ratio.toFixed(3),
              r.devPct,
              DATA.dataDate,
              DATA.fxDate,
            ].join(','));
          });
          var blob = new Blob(['\\uFEFF' + lines.join('\\n')], { type: 'text/csv;charset=utf-8;' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'paidapphunt-ppp-' + res.genre.slug + '-' + res.usd.toFixed(2) + '.csv';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(a.href);
        });

        render();
      })();
      </script>
${renderFooter(dataDate)}`;

  writeFileEnsureDir(path.join(DIST_DIR, isRoot ? 'ppp/index.html' : `ppp/${slug}/index.html`), html);
  registerIndexable(canonicalPath, isRoot ? '0.9' : '0.8', 'daily');
}

renderPppPage({ slug: '', genreObj: null });
for (const g of genres) {
  renderPppPage({ slug: g.slug, genreObj: g });
}

// Top 25 cross-country apps: /ppp/app/<id>/index.html
const topPppApps = rankedTopApps.slice(0, TOP_PPP_APPS_LIMIT);
for (const item of topPppApps) {
  const { id, app, footprint, teardown } = item;
  const canonicalPath = `/ppp/app/${id}/`;
  const usFp = footprint.get('us');
  const baseUsd = usFp?.usd || app.usPrice || item.minUsd || 0.99;
  const gInfo = genreById.get(String(app.genreId));
  const title = clampText(`${app.name} 40-Country PPP Price Breakdown · PaidAppHunt`, 60);
  const description = clampText(
    `Observed App Store storefront prices for ${app.name} across ${item.countryCount} tracked markets (${dataDate}): ${formatUsd(item.minUsd)}–${formatUsd(item.maxUsd)} USD equivalent.`,
    158,
  );
  const rows = [...footprint.entries()]
    .sort((a, b) => a[1].usd - b[1].usd)
    .map(([cc, f]) => {
      const ms = marketStats[cc];
      const devPct = baseUsd > 0 ? Math.round(((f.usd - baseUsd) / baseUsd) * 100) : 0;
      const cls = devPct > 15 ? 'over' : devPct < -15 ? 'under' : 'ok';
      return `            <tr>
              <td><a href="/rankings/${cc}/">${escapeHtml(ms?.zh || cc.toUpperCase())}</a> <span style="color:var(--fg-subtle);font-size:11px;">${cc.toUpperCase()}</span></td>
              <td class="num">#${f.rank}</td>
              <td class="num price">${escapeHtml(formatLocalPrice(f.price, f.cur))}</td>
              <td class="num">$${f.usd.toFixed(2)}</td>
              <td><span class="badge ${cls}">${devPct >= 0 ? '+' : ''}${devPct}% vs US</span></td>
            </tr>`;
    }).join('\n');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: app.name,
        operatingSystem: 'iOS',
        applicationCategory: app.genreName || 'MobileApplication',
        offers: { '@type': 'Offer', price: baseUsd.toFixed(2), priceCurrency: 'USD' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'PPP', item: `${SITE_URL}/ppp/` },
          { '@type': 'ListItem', position: 3, name: app.name, item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const html = `${renderHead({ title, description, canonicalPath, jsonLd, activeNav: 'ppp' })}
      <div class="crumb"><a href="/">首页</a> / <a href="/ppp/">PPP</a>${gInfo ? ` / <a href="/ppp/${gInfo.slug}/">${escapeHtml(gInfo.zh)}</a>` : ''} / ${escapeHtml(app.name)}</div>
      <div class="card-head" style="margin-bottom:10px;">
        ${app.icon ? `<img src="${escapeHtml(app.icon)}" alt="" width="64" height="64" decoding="async" referrerpolicy="no-referrer" style="width:64px;height:64px;border-radius:14px;" />` : ''}
        <div>
          <h1 style="margin:0;">${escapeHtml(app.name)} · 跨国 PPP 定价透视</h1>
          <p class="subtitle" style="margin:2px 0 0;">${escapeHtml(app.developer)} · ${escapeHtml(app.genreName || 'iOS')} · ${item.countryCount}/40 国在榜 · 快照 ${escapeHtml(dataDate)}</p>
        </div>
      </div>
      <div class="stat-grid">
        <div class="stat"><b>${formatUsd(baseUsd)}</b><span>美区基准 (USD)</span></div>
        <div class="stat"><b>${formatUsd(item.minUsd)}</b><span>最低观测区 (USD)</span></div>
        <div class="stat"><b>${formatUsd(item.maxUsd)}</b><span>最高观测区 (USD)</span></div>
        <div class="stat"><b>${item.countryCount}</b><span>上榜国家/地区</span></div>
      </div>
      <p class="meta-line">
        <a href="/app/${id}/">查看 App 档案页 →</a>
        ${teardown ? ` · <a href="/teardown/${teardown.slug}/">阅读万字深度拆解 →</a>` : ''}
        · <a href="${appStoreLink(id)}" rel="noopener noreferrer">App Store ↗</a>
        ${gInfo ? ` · <a href="/ppp/${gInfo.slug}/?price=${baseUsd.toFixed(2)}&cat=${gInfo.slug}">用 PPP 工具模拟该价格 →</a>` : ''}
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>国家/地区</th><th class="num">最优名次</th><th class="num">本地标价</th><th class="num">折合 USD</th><th>相对美区偏差</th></tr></thead>
          <tbody>
${rows}
          </tbody>
        </table>
      </div>
${renderFooter(dataDate)}`;

  writeFileEnsureDir(path.join(DIST_DIR, `ppp/app/${id}/index.html`), html);
  registerIndexable(canonicalPath, '0.7', 'daily');
}

// Pricing Benchmarks: /pricing-benchmarks/index.html
{
  const canonicalPath = '/pricing-benchmarks/';
  const title = 'App Store 14 大品类 × 10 大市场 P25/中位数/P75 价格基准表 · PaidAppHunt';
  const description = `基于 ${dataDate} 公开 Apple App Store paid:* 快照，汇总 US、JP、GB、DE、CN、TW、HK、KR、AU、FR 十大核心市场的 14 品类付费 App P25 / 中位数 / P75 价格分位数与样本量。`;
  const benchSections = genres.map((g) => {
    const bm = categoryBenchmarks[String(g.id)];
    const rows = MAJOR_BENCHMARK_MARKETS.map((cc) => {
      const m = bm.markets[cc];
      const ms = marketStats[cc];
      if (!m || m.n === 0) return '';
      return `            <tr>
              <td><a href="/rankings/${cc}/">${escapeHtml(ms.zh)}</a> (${cc.toUpperCase()})</td>
              <td>${ms.cur}</td>
              <td class="num">${m.n}</td>
              <td class="num">${formatUsd(m.p25)}</td>
              <td class="num price">${formatUsd(m.median)}</td>
              <td class="num">${formatUsd(m.p75)}</td>
              <td class="num">${m.localMedian !== null ? escapeHtml(formatCurrencyAmount(m.localMedian, ms.cur)) : '—'}</td>
            </tr>`;
    }).join('\n');
    return `      <section id="${g.slug}">
        <h2><a href="/ppp/${g.slug}/">${escapeHtml(g.zh)} (${escapeHtml(g.name)})</a></h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>市场</th><th>币种</th><th class="num">样本量</th><th class="num">P25 (USD)</th><th class="num">中位数 (USD)</th><th class="num">P75 (USD)</th><th class="num">本地中位近似</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
      </section>`;
  }).join('\n');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        name: 'PaidAppHunt iOS Paid App Pricing Benchmarks',
        description,
        url: `${SITE_URL}${canonicalPath}`,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        dateModified: dataDate,
        creator: { '@type': 'Organization', name: 'PaidAppHunt', url: `${SITE_URL}/` },
        distribution: [
          { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE_URL}/api/v1/benchmarks.json` },
          { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE_URL}/data/paid-ios-apps-index-${datasetMonth}.csv` },
        ],
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '定价分位数基准', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const html = `${renderHead({ title, description, canonicalPath, jsonLd, activeNav: 'ppp' })}
      <div class="crumb"><a href="/">首页</a> / <a href="/ppp/">PPP 定价生成器</a> / 定价分位数基准</div>
      <h1>14 大品类 × 10 大市场价格分位数基准（P25 / 中位数 / P75）</h1>
      <p class="subtitle">${escapeHtml(description)}</p>
      <p class="meta-line">快照日期：${escapeHtml(dataDate)} · 汇率基准：${escapeHtml(fxDate)} · CC BY 4.0 · <a href="/api/v1/benchmarks.json">下载 JSON API →</a></p>
      <div class="chips">${genres.map((g) => `<a class="chip" href="#${g.slug}">${escapeHtml(g.zh)}</a>`).join('\n      ')}</div>
      <div class="notice info">${MANDATORY_DISCLAIMER} 全部价格按公开 RSS 榜单实时采样折算，样本量 n 随各区官方付费榜可得条目数波动。</div>
${benchSections}
${renderFooter(dataDate)}`;

  writeFileEnsureDir(path.join(DIST_DIR, 'pricing-benchmarks/index.html'), html);
  registerIndexable(canonicalPath, '0.8', 'daily');
}

// ---------------------------------------------------------------------------
// 5. VS Comparisons, Pricing Model & Alternatives (STRICT Thin-Content Gate!)
// ---------------------------------------------------------------------------

/**
 * Evaluate the mandatory 3-rule Thin-Content Build Gate:
 *   1. >= 3 real observed price tiers (with country + currency + sample date)
 *   2. >= 1 unique computed metric (e.g. % vs US Top 20 median, multi-market spread)
 *   3. >= 3 concrete pain-point/tradeoff bullets derived from real snapshot metadata or teardown excerpts
 */
function evaluateThinContentGate({ routePath, observedPriceTiers, computedMetrics, concreteBullets, extraFailureReason }) {
  const reasons = [];
  if (extraFailureReason) reasons.push(extraFailureReason);
  if (observedPriceTiers < 3) reasons.push(`observedPriceTiers=${observedPriceTiers} < 3`);
  if (computedMetrics < 1) reasons.push(`computedMetrics=${computedMetrics} < 1`);
  if (concreteBullets < 3) reasons.push(`concreteBullets=${concreteBullets} < 3`);
  const passed = reasons.length === 0;
  if (!passed) {
    const msg = `THIN_CONTENT_NOINDEX: ${routePath} (${reasons.join('; ')})`;
    console.log(msg);
    thinContentLogs.push(msg);
  }
  return { passed, reasons, robots: passed ? 'index,follow' : 'noindex,follow' };
}

function getAppRowsForMarkets(appId, ccs = ['us', 'gb', 'de', 'jp', 'cn']) {
  const fp = appFootprint.get(String(appId));
  if (!fp) return [];
  const rows = [];
  for (const cc of ccs) {
    const entry = fp.get(cc);
    if (entry) rows.push({ cc, ...entry });
  }
  return rows;
}

function buildComparisonPage({ routePath, title, h1, subtitle, tableHeaders, tableRows, computedMetricLine, bullets, faqItems, crossLinks, gate, noticeText }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'FAQPage',
        mainEntity: faqItems.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: '对比与替代品', item: `${SITE_URL}/vs/` },
          { '@type': 'ListItem', position: 3, name: h1, item: `${SITE_URL}${routePath}` },
        ],
      },
    ],
  };

  const html = `${renderHead({ title, description: clampText(subtitle, 158), canonicalPath: routePath, jsonLd, robots: gate.robots })}
      <div class="crumb"><a href="/">首页</a> / <a href="/vs/">对比与替代品</a> / ${escapeHtml(h1)}</div>
      <h1>${escapeHtml(h1)}</h1>
      <p class="subtitle">${escapeHtml(subtitle)}</p>
      <p class="meta-line">数据快照：${escapeHtml(dataDate)} · 索引状态：${gate.passed ? '<span class="badge ok">已过检 · index</span>' : '<span class="badge warn">样本不足 · noindex</span>'}</p>
      ${noticeText ? `<div class="notice">${escapeHtml(noticeText)}</div>` : ''}
      ${computedMetricLine ? `<div class="stat-grid">${computedMetricLine}</div>` : ''}
      <div class="table-wrap">
        <table>
          <thead><tr>${tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>
${tableRows}
          </tbody>
        </table>
      </div>
      <h2>实测取舍与用户痛点（基于快照元数据与拆解正文）</h2>
      <ul class="bullets">
        ${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('\n        ')}
      </ul>
      ${crossLinks.length ? `<div class="chips">${crossLinks.map((l) => `<a class="chip" href="${l.href}">${escapeHtml(l.label)}</a>`).join('\n      ')}</div>` : ''}
      <section class="faq">
        <h2>常见问题</h2>
        ${faqItems.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n        ')}
      </section>
${renderFooter(dataDate)}`;

  const relOut = path.join(routePath.replace(/^\/+|\/+$/g, ''), 'index.html');
  writeFileEnsureDir(path.join(DIST_DIR, relOut), html);
  if (gate.passed) registerIndexable(routePath, '0.7', 'weekly');
}

const vsDirectory = [];

// 4 Seed /vs/ pages — honest check against paid snapshot (NEVER fabricate competitor prices!)
const vsSeeds = [
  {
    routePath: '/vs/things-3-vs-todoist/',
    h1: 'Things 3 vs Todoist：买断制与订阅制任务管理真实数据对比',
    aName: 'Things 3',
    aId: '904237743',
    bName: 'Todoist',
    bId: null,
    genreId: '6007',
    note: `Things 3 为买断制付费 App（已收录于 ${dataDate} 付费榜快照，40 国上榜）；Todoist 为免费下载+订阅制，不在 PaidAppHunt 付费总榜快照内，故本页不杜撰 Todoist 订阅价格，按 Thin-Content 门禁降级为 noindex 直到补齐带日期的官方报价样本。`,
  },
  {
    routePath: '/vs/notability-vs-goodnotes-6/',
    h1: 'Notability vs GoodNotes 6：手写笔记双雄对比',
    aName: 'Notability',
    aId: null,
    bName: 'GoodNotes 6',
    bId: null,
    genreId: '6007',
    note: 'Notability 与 GoodNotes 6 均为免费下载+内购/订阅制，未出现在本期的 paid:* 买断付费榜快照中。我们拒绝编造价格或评分，因此触发 Thin-Content 门禁（noindex,follow）并移出 sitemap，同时列出快照中真实存在的付费效率笔记替代方案。',
  },
  {
    routePath: '/vs/procreate-vs-adobe-fresco/',
    h1: 'Procreate (Pocket) vs Adobe Fresco：绘画工具买断与生态对比',
    aName: 'Procreate Pocket',
    aId: '916366645',
    bName: 'Adobe Fresco',
    bId: null,
    genreId: '6008',
    note: '快照中收录了 Procreate Pocket（id 916366645，美区 $5.99 买断，图形与设计分类），但 Adobe Fresco 不在付费榜快照内，因此缺少对手真实带日期报价，触发 Thin-Content 门禁（noindex,follow）。',
  },
  {
    routePath: '/vs/halide-vs-procamera/',
    h1: 'Halide vs ProCamera：专业手动相机对比',
    aName: 'Halide',
    aId: null,
    bName: 'ProCamera.',
    bId: '694647259',
    genreId: '6008',
    note: 'ProCamera.（id 694647259）出现在本期英国/德国等摄影付费榜（如 GB £19.99、DE €21.99）；Halide 未在本期 paid:* 快照中观测到价格，为避免编造报价，触发 Thin-Content 门禁（noindex,follow）。',
  },
];

for (const seed of vsSeeds) {
  const aRows = seed.aId ? getAppRowsForMarkets(seed.aId, ['us', 'gb', 'de', 'jp', 'cn']) : [];
  const bRows = seed.bId ? getAppRowsForMarkets(seed.bId, ['us', 'gb', 'de', 'jp', 'cn']) : [];
  const appA = seed.aId ? apps[seed.aId] : null;
  const appB = seed.bId ? apps[seed.bId] : null;
  const tdA = seed.aId ? teardownByAppId.get(seed.aId) : null;
  const tdB = seed.bId ? teardownByAppId.get(seed.bId) : null;
  const usMedInfo = usTop20Median.get(seed.genreId);

  const missingCompetitor = (!seed.aId || aRows.length === 0) && (!seed.bId || bRows.length === 0)
    ? `missing snapshot pricing for both ${seed.aName} and ${seed.bName}`
    : !seed.aId || aRows.length === 0
      ? `missing observed snapshot pricing for ${seed.aName}`
      : !seed.bId || bRows.length === 0
        ? `missing observed snapshot pricing for ${seed.bName}`
        : '';

  const priceTiers = [];
  for (const r of aRows) priceTiers.push({ name: seed.aName, cc: r.cc, price: formatLocalPrice(r.price, r.cur), usd: r.usd, rank: r.rank });
  for (const r of bRows) priceTiers.push({ name: seed.bName, cc: r.cc, price: formatLocalPrice(r.price, r.cur), usd: r.usd, rank: r.rank });

  const bullets = [];
  if (appA && appA.rating) bullets.push(`${seed.aName}（快照 ${dataDate}）评分 ${appA.rating.toFixed(1)}★ / ${Intl.NumberFormat('en').format(appA.ratingCount || 0)} 条，包体 ${appA.sizeMb || '—'} MB，最近更新 ${appA.updatedDate || '—'}。`);
  if (appB && appB.rating) bullets.push(`${seed.bName}（快照 ${dataDate}）评分 ${appB.rating.toFixed(1)}★ / ${Intl.NumberFormat('en').format(appB.ratingCount || 0)} 条，包体 ${appB.sizeMb || '—'} MB，最近更新 ${appB.updatedDate || '—'}。`);
  if (tdA) bullets.push(...extractTeardownBullets(tdA.body, ['订阅', '买断', '缺点', '短板', '代价', '局限', '风险'], 2));
  if (tdB) bullets.push(...extractTeardownBullets(tdB.body, ['订阅', '买断', '缺点', '短板', '代价', '局限', '风险'], 2));
  if (bullets.length < 3) {
    bullets.push(`本页严格区分“付费榜可验证价格”与“未采样订阅产品”：${seed.aName} 或 ${seed.bName} 至少一方不在 ${dataDate} paid:* 快照中。`);
  }

  let computedMetrics = 0;
  let statHtml = '';
  const leadApp = appA?.usPrice > 0 ? { name: seed.aName, price: appA.usPrice } : (appB?.usPrice > 0 ? { name: seed.bName, price: appB.usPrice } : null);
  if (leadApp && usMedInfo) {
    const pct = Math.round(((leadApp.price - usMedInfo.medianUsd) / usMedInfo.medianUsd) * 100);
    computedMetrics += 1;
    statHtml = `<div class="stat"><b>${formatUsd(leadApp.price)}</b><span>${escapeHtml(leadApp.name)} 美区价格</span></div>
        <div class="stat"><b>${formatUsd(usMedInfo.medianUsd)}</b><span>美区分类 Top 20 中位数 (n=${usMedInfo.n})</span></div>
        <div class="stat"><b>${pct >= 0 ? '+' : ''}${pct}%</b><span>相对中位数偏差</span></div>`;
  }

  const gate = evaluateThinContentGate({
    routePath: seed.routePath,
    observedPriceTiers: priceTiers.length,
    computedMetrics,
    concreteBullets: bullets.length,
    extraFailureReason: missingCompetitor,
  });

  const rowsHtml = priceTiers.length
    ? priceTiers.map((t) => `            <tr><td>${escapeHtml(t.name)}</td><td>${t.cc.toUpperCase()}</td><td class="num price">${escapeHtml(t.price)}</td><td class="num">$${t.usd.toFixed(2)}</td><td class="num">#${t.rank}</td><td>${dataDate}</td></tr>`).join('\n')
    : `            <tr><td colspan="6" style="color:var(--fg-subtle);">两款目标 App 均未在 ${dataDate} 付费榜 paid:* 快照中出现；请查看下方同类买断制替代方案。</td></tr>`;

  const crossLinks = [];
  if (seed.aId && topStaticAppIds.has(seed.aId)) crossLinks.push({ href: `/app/${seed.aId}/`, label: `${seed.aName} 档案页` });
  if (seed.bId && topStaticAppIds.has(seed.bId)) crossLinks.push({ href: `/app/${seed.bId}/`, label: `${seed.bName} 档案页` });
  if (tdA) crossLinks.push({ href: `/teardown/${tdA.slug}/`, label: `${seed.aName} 深度拆解` });
  if (tdB) crossLinks.push({ href: `/teardown/${tdB.slug}/`, label: `${seed.bName} 深度拆解` });
  const gSlug = genreById.get(seed.genreId)?.slug;
  if (gSlug) crossLinks.push({ href: `/category/${gSlug}/`, label: `浏览同类付费 App 榜单` });
  crossLinks.push({ href: `/pricing-benchmarks/`, label: `查看价格分位数基准` });

  buildComparisonPage({
    routePath: seed.routePath,
    title: `${seed.h1} · PaidAppHunt`,
    h1: seed.h1,
    subtitle: `${seed.aName} 与 ${seed.bName} 的公开 Storefront 标价核验、跨区偏差与取舍说明。`,
    tableHeaders: ['App', '国家/地区', '本地标价', 'USD 近似', '最优名次', '采样日期'],
    tableRows: rowsHtml,
    computedMetricLine: statHtml,
    bullets,
    faqItems: [
      { q: `为什么 ${seed.routePath} 标注了 noindex？`, a: 'PaidAppHunt 启用了严格的 Thin-Content 门禁：当对比双方中任意一方缺乏本期带日期的公开付费榜价格快照时，我们拒绝杜撰价格，自动标记 noindex,follow 并移出 sitemap。' },
      { q: '如何获取同类已完成验证的买断制替代品？', a: '可通过上方分类榜单或 /alternatives/ 替代品矩阵浏览已完成 40 国采样的付费 App。' },
    ],
    crossLinks,
    gate,
    noticeText: seed.note,
  });
  vsDirectory.push({ routePath: seed.routePath, title: seed.h1, group: 'VS 对比', passed: gate.passed, note: gate.passed ? '已过检' : gate.reasons.join('; ') });
}

// 7 Seed /pricing-model/one-time-vs-subscription/<cat>/ pages
const pricingModelCats = ['productivity', 'photo-video', 'utilities', 'health-fitness', 'finance', 'music', 'education'];
for (const slug of pricingModelCats) {
  const g = genreBySlug.get(slug);
  if (!g) continue;
  const gId = String(g.id);
  const routePath = `/pricing-model/one-time-vs-subscription/${slug}/`;
  const usRows = (markets.us?.charts?.[`paid:${gId}`] || []).slice(0, 15).filter((r) => apps[String(r.id)] && Number(r.usd) > 0);
  const bmUs = categoryBenchmarks[gId]?.markets?.us;
  const usMedInfo = usTop20Median.get(gId);
  const catTeardowns = teardownDocs.filter((td) => td.genreId === gId);

  const tableRows = usRows.slice(0, 10).map((r) => {
    const a = apps[String(r.id)];
    const td = teardownByAppId.get(String(r.id));
    const diffPct = bmUs?.median ? Math.round(((Number(r.usd) - bmUs.median) / bmUs.median) * 100) : 0;
    const appHref = topStaticAppIds.has(String(r.id)) ? `/app/${r.id}/` : appStoreLink(r.id);
    return `            <tr>
              <td>#${r.r}</td>
              <td><a href="${appHref}">${escapeHtml(a.name)}</a>${td ? ` · <a href="/teardown/${td.slug}/">拆解</a>` : ''}</td>
              <td class="num price">${escapeHtml(formatLocalPrice(r.p, r.cur))}</td>
              <td class="num">${diffPct >= 0 ? '+' : ''}${diffPct}%</td>
              <td class="num">${a.rating ? `${a.rating.toFixed(1)}★ (${Intl.NumberFormat('en').format(a.ratingCount || 0)})` : '—'}</td>
              <td>${a.updatedDate || '—'}</td>
            </tr>`;
  }).join('\n');

  const p25 = bmUs?.p25 ?? 0;
  const med = bmUs?.median ?? 0;
  const p75 = bmUs?.p75 ?? 0;
  const bullets = [
    `美区 ${g.zh} 付费榜（n=${bmUs?.n || 0}）的一次性买断价位分布在 P25 ${formatUsd(p25)}、中位数 ${formatUsd(med)}、P75 ${formatUsd(p75)}，三年总拥有成本（TCO）在无强制大版本升级前提下等同于首购价。`,
    `样本内已有多篇深度拆解验证“买断 + 可选内购/小费/生态矩阵”如何替代强制订阅（本品类已沉淀 ${catTeardowns.length} 篇深度拆解）。`,
    ...catTeardowns.slice(0, 3).map((td) => {
      const linked = apps[td.appId];
      return `${td.appName}（${linked?.usPrice ? `$${linked.usPrice.toFixed(2)}` : '见快照'}，${linked?.rating ? `${linked.rating.toFixed(1)}★` : ''}）：${clampText(stripMarkdownPlain(td.summary), 95)}`;
    }),
  ];

  const gate = evaluateThinContentGate({
    routePath,
    observedPriceTiers: usRows.length,
    computedMetrics: med > 0 ? 2 : 0,
    concreteBullets: bullets.length,
  });

  const statHtml = `
        <div class="stat"><b>${formatUsd(p25)}</b><span>美区买断 P25</span></div>
        <div class="stat"><b>${formatUsd(med)}</b><span>美区买断中位数 (n=${bmUs?.n || 0})</span></div>
        <div class="stat"><b>${formatUsd(p75)}</b><span>美区买断 P75</span></div>
        <div class="stat"><b>${usMedInfo ? formatUsd(usMedInfo.medianUsd) : '—'}</b><span>Top 20 中位数</span></div>`;

  const crossLinks = [
    { href: `/ppp/${slug}/`, label: `${g.zh} 40 国 PPP 定价工具` },
    { href: `/category/${slug}/`, label: `${g.zh} 分类榜单` },
    { href: `/pricing-benchmarks/#${slug}`, label: `10 大市场分位数对比` },
    ...catTeardowns.slice(0, 3).map((td) => ({ href: `/teardown/${td.slug}/`, label: `${td.appName} 拆解` })),
  ];

  buildComparisonPage({
    routePath,
    title: `${g.zh} (${g.name})：买断制 vs 订阅制价格基准与实测样本 · PaidAppHunt`,
    h1: `${g.zh} (${g.name})：买断制 vs 订阅制对比`,
    subtitle: `基于 ${dataDate} 美区与 40 国 App Store paid:${gId} 快照，呈现 ${g.zh} 品类真实买断价位带、Top 20 中位数与拆解样本中的商业取舍。`,
    tableHeaders: ['美区名次', 'App', '美区标价', '相对品类P50', '评分 (量)', '最近更新'],
    tableRows,
    computedMetricLine: statHtml,
    bullets,
    faqItems: [
      { q: `${g.zh} 品类的主流买断价是多少？`, a: `按 ${dataDate} 美区快照（n=${bmUs?.n || 0}），四分位区间为 ${formatUsd(p25)}–${formatUsd(p75)}，中位数为 ${formatUsd(med)}。` },
      { q: '为什么不直接对比某款订阅 App 的年费？', a: 'PaidAppHunt 仅基于每日自动采集的公开 paid:* 榜单快照计算价格，不凭记忆写入未在快照内采集的订阅 SKU。' },
    ],
    crossLinks,
    gate,
    noticeText: `口径声明：下表全部价格取自 ${dataDate} 美国 App Store paid:${gId} 公开榜单（${MANDATORY_DISCLAIMER}）。`,
  });
  vsDirectory.push({ routePath, title: `${g.zh}：买断制 vs 订阅制`, group: '商业模式对比', passed: gate.passed, note: gate.passed ? '已过检' : gate.reasons.join('; ') });
}

// 4 Seed /alternatives/<brand>/ pages — real paid alternatives from snapshot!
const altSeeds = [
  {
    routePath: '/alternatives/notion/',
    brand: 'Notion',
    genreId: '6007',
    preferredIds: ['904237743', '775737172', '6447090616', '6822194774', '777310222', '390017969', '1085978097'],
    subtitle: `如果你在找 Notion 的一次性买断 / 本地优先替代品，以下均取自 PaidAppHunt ${dataDate} 效率工具（6007）付费榜真实快照。`,
  },
  {
    routePath: '/alternatives/lightroom/',
    brand: 'Lightroom',
    genreId: '6008',
    preferredIds: ['730712409', '1062022008', '6472380172', '596026805', '924695435', '6803329435', '754105884'],
    subtitle: '面向拒绝长期修图订阅的摄影师，汇总 PaidAppHunt 摄影与录像（6008）付费榜真实上榜的买断制相机与修图工具。',
  },
  {
    routePath: '/alternatives/calm/',
    brand: 'Calm',
    genreId: '6013',
    preferredIds: ['1164801111', '963034692', '307219387', '1210251567', '347400507', '363978811', '1044950341'],
    subtitle: '面向想用一次性付费替代冥想/睡眠/习惯高年费订阅的用户，列出健康健美（6013）付费榜真实在榜应用。',
  },
  {
    routePath: '/alternatives/strava/',
    brand: 'Strava',
    genreId: '6013',
    preferredIds: ['1241909999', '1202650514', '686923970', '1062745479', '1164801111', '363978811', '1044950341'],
    subtitle: '面向耐力运动与 Apple Watch 用户，精选健康健美（6013）付费榜真实买断制训练、地图与 HealthKit 分析工具。',
  },
  {
    routePath: '/alternatives/camscanner/',
    brand: 'CamScanner',
    genreId: '6000',
    preferredIds: ['342548956', '347345474', '335047649', '307868751', '401818935'],
    subtitle: '面向拒绝文档扫描与名片 OCR 年费订阅的商务用户，汇总 PaidAppHunt 商务分类（6000）付费榜真实买断扫描与 PDF 工具。',
  },
  {
    routePath: '/alternatives/logic-pro/',
    brand: 'Logic Pro / GarageBand 订阅扩展',
    genreId: '6011',
    preferredIds: ['1207839273', '432850619', '1633243177', '363738376', '497716362', '467923185', '298206806'],
    subtitle: '面向移动端编曲、多轨录音与专业乐谱演奏者，汇总 PaidAppHunt 音乐分类（6011）付费榜真实买断 DAW、循环采样与练习工具。',
  },
];

for (const seed of altSeeds) {
  const g = genreById.get(seed.genreId);
  const usMedInfo = usTop20Median.get(seed.genreId);
  const candidates = seed.preferredIds
    .map((id) => {
      const a = apps[id];
      const fp = appFootprint.get(id);
      if (!a || !fp) return null;
      const usEntry = fp.get('us');
      const priceUsd = usEntry?.usd || a.usPrice || 0;
      if (priceUsd <= 0) return null;
      return { id, a, fp, priceUsd, priceText: usEntry ? formatLocalPrice(usEntry.price, usEntry.cur) : formatUsd(priceUsd), td: teardownByAppId.get(id) };
    })
    .filter(Boolean);

  const avgAltUsd = candidates.length ? Number((candidates.reduce((s, c) => s + c.priceUsd, 0) / candidates.length).toFixed(2)) : 0;
  const diffVsMedian = usMedInfo && avgAltUsd > 0 ? Math.round(((avgAltUsd - usMedInfo.medianUsd) / usMedInfo.medianUsd) * 100) : null;

  const tableRows = candidates.map((c) => {
    const appHref = topStaticAppIds.has(c.id) ? `/app/${c.id}/` : appStoreLink(c.id);
    const pct = usMedInfo ? Math.round(((c.priceUsd - usMedInfo.medianUsd) / usMedInfo.medianUsd) * 100) : 0;
    return `            <tr>
              <td><div class="app-cell">${renderAppIconHtml(c.a.icon, c.a.name, 34, 8)}<div><a href="${appHref}">${escapeHtml(c.a.name)}</a><div class="dev">${escapeHtml(c.a.developer)}</div></div></div></td>
              <td class="num price">${escapeHtml(c.priceText)}</td>
              <td class="num"><span class="badge ${pct > 15 ? 'over' : pct < -15 ? 'under' : 'ok'}">${pct >= 0 ? '+' : ''}${pct}%</span></td>
              <td class="num">${c.fp.size}/40</td>
              <td class="num">${c.a.rating ? `${c.a.rating.toFixed(1)}★ (${Intl.NumberFormat('en').format(c.a.ratingCount || 0)})` : '—'}</td>
              <td>${c.td ? `<a href="/teardown/${c.td.slug}/">深度拆解 →</a>` : c.a.updatedDate || '—'}</td>
            </tr>`;
  }).join('\n');

  const bullets = candidates.slice(0, 4).map((c) => {
    const base = `${c.a.name}（美区 ${c.priceText}，${c.fp.size} 国上榜，${c.a.rating ? `${c.a.rating.toFixed(1)}★` : '无评分'}，${c.a.sizeMb || '—'} MB，更新于 ${c.a.updatedDate || '—'}）`;
    return c.td ? `${base}：${clampText(stripMarkdownPlain(c.td.summary), 88)}` : base;
  });

  const gate = evaluateThinContentGate({
    routePath: seed.routePath,
    observedPriceTiers: candidates.length,
    computedMetrics: diffVsMedian !== null ? 1 : 0,
    concreteBullets: bullets.length,
  });

  const statHtml = `
        <div class="stat"><b>${candidates.length}</b><span>真实付费替代品</span></div>
        <div class="stat"><b>${formatUsd(avgAltUsd)}</b><span>替代品美区均价</span></div>
        <div class="stat"><b>${usMedInfo ? formatUsd(usMedInfo.medianUsd) : '—'}</b><span>分类 Top 20 中位数</span></div>
        <div class="stat"><b>${diffVsMedian !== null ? `${diffVsMedian >= 0 ? '+' : ''}${diffVsMedian}%` : '—'}</b><span>相对中位数偏差</span></div>`;

  const crossLinks = [
    ...(g ? [{ href: `/category/${g.slug}/`, label: `${g.zh} 完整榜单` }, { href: `/ppp/${g.slug}/`, label: `${g.zh} PPP 定价器` }] : []),
    ...candidates.filter((c) => c.td).slice(0, 4).map((c) => ({ href: `/teardown/${c.td.slug}/`, label: `${c.a.name} 拆解` })),
  ];

  buildComparisonPage({
    routePath: seed.routePath,
    title: `${seed.brand} 买断制替代品矩阵（${candidates.length} 款真实上榜 App）· PaidAppHunt`,
    h1: `${seed.brand} 付费买断替代品矩阵`,
    subtitle: seed.subtitle,
    tableHeaders: ['App', '美区标价', '相对 Top20 中位', '上榜国数', '评分 (量)', '拆解 / 更新'],
    tableRows,
    computedMetricLine: statHtml,
    bullets,
    faqItems: [
      { q: `为什么页面里没有列出 ${seed.brand} 自身的订阅价？`, a: `PaidAppHunt 仅收录每日公开抓包的 App Store paid:* 快照；我们不手工写入未在快照内采集的 ${seed.brand} 订阅 SKU，以确保每条数字都有可核验采样日期（${dataDate}）。` },
      { q: '这些替代品是否一定没有内购？', a: '部分买断 App 会附带可选打赏、云同步或大版本扩展内购，请点击对应深度拆解或 App Store 链接核实。' },
    ],
    crossLinks,
    gate,
    noticeText: `快照来源：${dataDate} 40 国 paid:* 公开榜；未列出未核验的 ${seed.brand} 订阅价格。${MANDATORY_DISCLAIMER}`,
  });
  vsDirectory.push({ routePath: seed.routePath, title: `${seed.brand} 付费买断替代品`, group: '替代品矩阵', passed: gate.passed, note: gate.passed ? '已过检' : gate.reasons.join('; ') });
}

// /vs/ index hub page
{
  const canonicalPath = '/vs/';
  const title = '对比、商业模式与替代品矩阵总览 · PaidAppHunt';
  const description = `PaidAppHunt 付费 App 对比（/vs/）、买断 vs 订阅商业模式基准（/pricing-model/）与替代品矩阵（/alternatives/），全站启用 Thin-Content 门禁（快照 ${dataDate}）。`;
  const listHtml = vsDirectory.map((d) => `            <tr>
              <td>${escapeHtml(d.group)}</td>
              <td><a href="${d.routePath}">${escapeHtml(d.title)}</a></td>
              <td><span class="badge ${d.passed ? 'ok' : 'warn'}">${d.passed ? 'index' : 'noindex'}</span></td>
              <td style="font-size:12px;color:var(--fg-subtle);">${escapeHtml(d.note)}</td>
            </tr>`).join('\n');
  const html = `${renderHead({ title, description, canonicalPath, activeNav: 'ppp' })}
      <div class="crumb"><a href="/">首页</a> / 对比与替代品</div>
      <h1>对比、商业模式与替代品矩阵</h1>
      <p class="subtitle">${escapeHtml(description)}</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>类型</th><th>页面</th><th>门禁状态</th><th>说明</th></tr></thead>
          <tbody>
${listHtml}
          </tbody>
        </table>
      </div>
${renderFooter(dataDate)}`;
  writeFileEnsureDir(path.join(DIST_DIR, 'vs/index.html'), html);
  registerIndexable(canonicalPath, '0.7', 'weekly');
}

// ---------------------------------------------------------------------------
// 6. Lightweight Paywall Index (/paywall/index.html)
//    4 filter dimensions ONLY: 墙型 / 试用期 / 价格锚点 / 品类
// ---------------------------------------------------------------------------

const PAYWALL_EXTRA_GENRES = {
  '6003': { slug: 'travel', zh: '旅游' },
  '6004': { slug: 'sports', zh: '体育' },
  '6006': { slug: 'reference', zh: '参考' },
  '6009': { slug: 'news', zh: '新闻' },
  '6010': { slug: 'navigation', zh: '导航' },
  '6020': { slug: 'medical', zh: '医疗' },
  '6021': { slug: 'magazines', zh: '报刊杂志' },
  '6023': { slug: 'food-drink', zh: '美食佳饮' },
  '6024': { slug: 'shopping', zh: '购物' },
  '6026': { slug: 'developer-tools', zh: '开发者工具' },
  '6027': { slug: 'graphics-design', zh: '图形与设计' },
};

{
  const canonicalPath = '/paywall/';
  const paywallItems = teardownDocs.map((td) => {
    const app = apps[td.appId] || prevSnapshot?.apps?.[td.appId] || null;
    const fp = td.appId ? appFootprint.get(td.appId) : null;
    const usEntry = fp?.get('us');
    const usd = Number(usEntry?.usd || app?.usPrice || 0);
    const priceLabel = usEntry ? formatLocalPrice(usEntry.price, usEntry.cur) : (app ? formatAppHeadlinePrice(app) : '—');
    const sampleText = `${td.summary}\n${td.body.slice(0, 6000)}`;

    // Honest rule-based classification — never fabricate hard paywalls!
    let wallType = '买断';
    if (/硬付费墙|硬墙|hard paywall/i.test(td.body)) {
      wallType = '硬墙';
    } else if (app && usd === 0) {
      wallType = '软墙';
    } else if (/(?<!不|无|零|非)(?:买断\s*\+\s*(?:订阅|内购|小费|功能解锁)|内购解锁|双轨|高级订阅|可选订阅|小费内购)/.test(sampleText)) {
      wallType = '混合';
    }

    let trial = '未标注';
    if (/免费试用|\d+\s*天试用|free trial/i.test(sampleText)) {
      trial = '有试用提及';
    } else if (/无试用|不提供免费试用|直接买断|先付后用/.test(sampleText)) {
      trial = '无试用';
    }

    let anchor = '≥ $15.00';
    if (usd <= 0) anchor = '未定/免费';
    else if (usd <= 2.99) anchor = '≤ $2.99';
    else if (usd <= 6.99) anchor = '$3.00–$6.99';
    else if (usd <= 14.99) anchor = '$7.00–$14.99';

    const gObj = genreById.get(td.genreId);
    const extraGenre = PAYWALL_EXTRA_GENRES[td.genreId];
    const catSlug = gObj?.slug || extraGenre?.slug || 'other';
    const catZh = gObj?.zh || extraGenre?.zh || '其他';

    return {
      slug: td.slug,
      appId: td.appId,
      name: td.appName,
      developer: td.developer,
      icon: app?.icon || '',
      initials: monogramInitials(td.appName),
      bg: monogramColor(td.appName),
      priceLabel,
      usd,
      countryCount: fp ? fp.size : 0,
      rating: app?.rating ? Number(app.rating.toFixed(1)) : null,
      wallType,
      trial,
      anchor,
      catSlug,
      catZh,
      summary: clampText(stripMarkdownPlain(td.summary), 130),
      date: td.date,
      hasAppPage: Boolean(td.appId && topStaticAppIds.has(td.appId)),
    };
  });

  const wallCounts = {};
  for (const it of paywallItems) wallCounts[it.wallType] = (wallCounts[it.wallType] || 0) + 1;
  const catOptions = [...new Map(paywallItems.map((it) => [it.catSlug, it.catZh])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hans-CN'));

  const title = `付费 App Paywall 轻索引（${paywallItems.length} 款真实拆解样本）· PaidAppHunt`;
  const description = `基于 ${paywallItems.length} 篇 PaidAppHunt 深度拆解与官方 mzstatic 图标的轻量化付费墙索引，支持墙型（买断/硬墙/软墙/混合）、试用期、价格锚点与品类 4 维筛选。`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        url: `${SITE_URL}${canonicalPath}`,
        description,
        dateModified: dataDate,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Paywall 索引', item: `${SITE_URL}${canonicalPath}` },
        ],
      },
    ],
  };

  const ssrCards = paywallItems.slice(0, 18).map((it) => `        <article class="card">
          <div class="card-head">
            ${renderAppIconHtml(it.icon, it.name, 42, 10)}
            <div>
              <div class="card-title"><a href="/teardown/${it.slug}/">${escapeHtml(it.name)}</a></div>
              <div class="card-sub">${escapeHtml(it.developer)} · ${it.countryCount} 国${it.rating ? ` · ${it.rating}★` : ''}</div>
            </div>
          </div>
          <div class="card-meta">
            <span class="badge ok">${escapeHtml(it.wallType)}</span>
            <span class="chip" style="padding:2px 8px;font-size:11px;">${escapeHtml(it.priceLabel)}</span>
            <span class="chip" style="padding:2px 8px;font-size:11px;">${escapeHtml(it.trial)}</span>
            <span class="chip" style="padding:2px 8px;font-size:11px;">${escapeHtml(it.catZh)}</span>
          </div>
          <p class="card-desc">${escapeHtml(it.summary)}</p>
          <div class="card-foot">
            <a href="/teardown/${it.slug}/">拆解长文 →</a>
            ${it.hasAppPage ? `<a href="/app/${it.appId}/">App 档案</a>` : `<a href="${appStoreLink(it.appId)}" rel="noopener noreferrer">App Store ↗</a>`}
          </div>
        </article>`).join('\n');

  const html = `${renderHead({ title, description, canonicalPath, jsonLd, activeNav: 'paywall' })}
      <div class="crumb"><a href="/">首页</a> / Paywall 索引</div>
      <h1>付费 App Paywall 轻索引</h1>
      <p class="subtitle">${escapeHtml(description)}</p>
      <div class="stat-grid">
        <div class="stat"><b>${paywallItems.length}</b><span>实测拆解样本</span></div>
        <div class="stat"><b>${wallCounts['买断'] || 0}</b><span>纯买断</span></div>
        <div class="stat"><b>${wallCounts['混合'] || 0}</b><span>买断 + 内购/订阅混合</span></div>
        <div class="stat"><b>${wallCounts['硬墙'] || 0}</b><span>硬墙 (实测提及)</span></div>
      </div>

      <section class="panel" aria-label="Paywall Filters">
        <div class="controls">
          <div class="field">
            <label for="pw-wall">墙型</label>
            <select id="pw-wall">
              <option value="all">全部墙型</option>
              <option value="买断">买断 (${wallCounts['买断'] || 0})</option>
              <option value="硬墙">硬墙 (${wallCounts['硬墙'] || 0})</option>
              <option value="软墙">软墙 (${wallCounts['软墙'] || 0})</option>
              <option value="混合">混合 (${wallCounts['混合'] || 0})</option>
            </select>
          </div>
          <div class="field">
            <label for="pw-trial">试用期</label>
            <select id="pw-trial">
              <option value="all">全部</option>
              <option value="有试用提及">有试用提及</option>
              <option value="无试用">无试用</option>
              <option value="未标注">未标注</option>
            </select>
          </div>
          <div class="field">
            <label for="pw-anchor">价格锚点</label>
            <select id="pw-anchor">
              <option value="all">全部价位</option>
              <option value="≤ $2.99">≤ $2.99</option>
              <option value="$3.00–$6.99">$3.00–$6.99</option>
              <option value="$7.00–$14.99">$7.00–$14.99</option>
              <option value="≥ $15.00">≥ $15.00</option>
              <option value="未定/免费">未定/免费</option>
            </select>
          </div>
          <div class="field">
            <label for="pw-cat">品类</label>
            <select id="pw-cat">
              <option value="all">全部品类</option>
              ${catOptions.map(([slug, label]) => `<option value="${escapeHtml(slug)}">${escapeHtml(label)}</option>`).join('\n              ')}
            </select>
          </div>
          <button class="btn" id="pw-reset" type="button">重置</button>
        </div>
        <p class="meta-line" id="pw-count" style="margin:10px 0 0;">显示 ${paywallItems.length} / ${paywallItems.length} 款 App · 仅使用官方 mzstatic 图标与真实拆解摘要（无伪造截图）。</p>
      </section>

      <div class="grid-cards" id="pw-grid">
${ssrCards}
      </div>

      <script id="pw-data" type="application/json">${serializeInlineJson(paywallItems)}</script>
      <script>
      (function () {
        var ITEMS = JSON.parse(document.getElementById('pw-data').textContent);
        var wEl = document.getElementById('pw-wall');
        var tEl = document.getElementById('pw-trial');
        var aEl = document.getElementById('pw-anchor');
        var cEl = document.getElementById('pw-cat');
        var grid = document.getElementById('pw-grid');
        var countEl = document.getElementById('pw-count');

        function esc(s) {
          return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c];
          });
        }

        function render() {
          var filtered = ITEMS.filter(function (it) {
            if (wEl.value !== 'all' && it.wallType !== wEl.value) return false;
            if (tEl.value !== 'all' && it.trial !== tEl.value) return false;
            if (aEl.value !== 'all' && it.anchor !== aEl.value) return false;
            if (cEl.value !== 'all' && it.catSlug !== cEl.value) return false;
            return true;
          });
          countEl.textContent = '显示 ' + filtered.length + ' / ' + ITEMS.length + ' 款 App · 仅使用官方 mzstatic 图标与真实拆解摘要（无伪造截图）。';
          if (!filtered.length) {
            grid.innerHTML = '<div class="notice">当前筛选组合下暂无已核验样本，可点击“重置”查看全部 ' + ITEMS.length + ' 款。</div>';
            return;
          }
          grid.innerHTML = filtered.map(function (it) {
            var img = it.icon
              ? '<img src="' + esc(it.icon) + '" alt="" width="42" height="42" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-initials="' + esc(it.initials || 'AP') + '" data-bg="' + esc(it.bg || '#2563eb') + '" />'
              : '<span class="icon-fallback" style="width:42px;height:42px;border-radius:10px;background:' + esc(it.bg || '#2563eb') + ';font-size:13px;" aria-hidden="true">' + esc(it.initials || 'AP') + '</span>';
            var rightLink = it.hasAppPage ? '<a href="/app/' + it.appId + '/">App 档案</a>' : (it.appId ? '<a href="https://apps.apple.com/app/id' + it.appId + '" rel="noopener noreferrer">App Store ↗</a>' : '');
            return '<article class="card">' +
              '<div class="card-head">' + img + '<div><div class="card-title"><a href="/teardown/' + esc(it.slug) + '/">' + esc(it.name) + '</a></div><div class="card-sub">' + esc(it.developer) + ' · ' + it.countryCount + ' 国' + (it.rating ? ' · ' + it.rating + '★' : '') + '</div></div></div>' +
              '<div class="card-meta"><span class="badge ok">' + esc(it.wallType) + '</span><span class="chip" style="padding:2px 8px;font-size:11px;">' + esc(it.priceLabel) + '</span><span class="chip" style="padding:2px 8px;font-size:11px;">' + esc(it.trial) + '</span><span class="chip" style="padding:2px 8px;font-size:11px;">' + esc(it.catZh) + '</span></div>' +
              '<p class="card-desc">' + esc(it.summary) + '</p>' +
              '<div class="card-foot"><a href="/teardown/' + esc(it.slug) + '/">拆解长文 →</a>' + rightLink + '</div>' +
            '</article>';
          }).join('');
        }

        grid.addEventListener('error', function (ev) {
          var el = ev.target;
          if (!el || el.tagName !== 'IMG' || !el.parentNode) return;
          var span = document.createElement('span');
          span.className = 'icon-fallback';
          span.style.cssText = 'width:42px;height:42px;border-radius:10px;font-size:13px;background:' + (el.getAttribute('data-bg') || '#2563eb');
          span.setAttribute('aria-hidden', 'true');
          span.textContent = el.getAttribute('data-initials') || 'AP';
          el.parentNode.replaceChild(span, el);
        }, true);

        function hasOption(sel, val) {
          for (var i = 0; i < sel.options.length; i++) {
            if (sel.options[i].value === val) return true;
          }
          return false;
        }

        function applyParamsFromUrl() {
          try {
            var sp = new URLSearchParams(location.search);
            var pairs = [['wall', wEl], ['trial', tEl], ['anchor', aEl], ['cat', cEl]];
            for (var i = 0; i < pairs.length; i++) {
              var v = sp.get(pairs[i][0]);
              if (v && hasOption(pairs[i][1], v)) pairs[i][1].value = v;
            }
          } catch (e) {}
        }

        function syncUrlParams() {
          try {
            var u = new URL(location.href);
            var pairs = [['wall', wEl], ['trial', tEl], ['anchor', aEl], ['cat', cEl]];
            for (var i = 0; i < pairs.length; i++) {
              if (pairs[i][1].value !== 'all') u.searchParams.set(pairs[i][0], pairs[i][1].value);
              else u.searchParams.delete(pairs[i][0]);
            }
            history.replaceState(null, '', u.pathname + (u.search ? u.search : ''));
          } catch (e) {}
        }

        [wEl, tEl, aEl, cEl].forEach(function (el) {
          el.addEventListener('change', function () {
            syncUrlParams();
            render();
          });
        });
        document.getElementById('pw-reset').addEventListener('click', function () {
          wEl.value = 'all'; tEl.value = 'all'; aEl.value = 'all'; cEl.value = 'all';
          syncUrlParams();
          render();
        });
        applyParamsFromUrl();
        render();
      })();
      </script>
${renderFooter(dataDate)}`;

  writeFileEnsureDir(path.join(DIST_DIR, 'paywall/index.html'), html);
  registerIndexable(canonicalPath, '0.8', 'weekly');
}

// ---------------------------------------------------------------------------
// 7. GEO & Open Dataset (CC BY 4.0)
// ---------------------------------------------------------------------------

const openApps = rankedTopApps.slice(0, OPEN_DATASET_LIMIT).map((item, idx) => {
  const { id, app, countryCount, appearances, bestRank, bestMarket, minUsd, maxUsd, teardown } = item;
  const sfCode = extractStorefrontCode(app.storeUrl) || 'US';
  return {
    rank: idx + 1,
    app_id: id,
    name: app.name,
    developer: app.developer,
    genre_id: app.genreId || '',
    genre_name: app.genreName || '',
    us_price_usd: Number.isFinite(Number(app.usPrice)) ? Number(Number(app.usPrice).toFixed(2)) : null,
    headline_price: formatAppHeadlinePrice(app),
    currency: STOREFRONT_CURRENCY[sfCode.toLowerCase()] || 'USD',
    rating: app.rating ? Number(app.rating.toFixed(2)) : null,
    rating_count: app.ratingCount || 0,
    rating_storefront: sfCode,
    country_count: countryCount,
    chart_appearances: appearances,
    best_rank: bestRank,
    best_market: bestMarket,
    min_usd: minUsd,
    max_usd: maxUsd,
    teardown_url: teardown ? `${SITE_URL}/teardown/${teardown.slug}/` : '',
    app_url: topStaticAppIds.has(id) ? `${SITE_URL}/app/${id}/` : appStoreLink(id),
    snapshot_date: dataDate,
    license: 'CC-BY-4.0',
  };
});

// Open CSV & JSON snapshot
const csvHeader = Object.keys(openApps[0] || {});
const csvLines = [
  csvHeader.join(','),
  ...openApps.map((row) => csvHeader.map((k) => escapeCsv(row[k])).join(',')),
];
const datasetCsvPath = path.join(DIST_DIR, `data/paid-ios-apps-index-${datasetMonth}.csv`);
const datasetJsonPath = path.join(DIST_DIR, `data/paid-ios-apps-index-${datasetMonth}.json`);
writeFileEnsureDir(datasetCsvPath, `${csvLines.join('\n')}\n`);
const appsApiPayload = {
  schemaVersion: 1,
  license: 'CC-BY-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'PaidAppHunt (https://paidapphunt.com/)',
  contact: CONTACT_EMAIL,
  dataDate,
  prevDate,
  fxDate,
  methodology: 'Top 200 unique paid iOS apps ranked by tracked-country count (out of 40 Apple App Store markets) and total paid:* chart appearances. Prices are public storefront list prices converted approximately to USD; excludes taxes/FX fees.',
  count: openApps.length,
  apps: openApps,
};
writeFileEnsureDir(datasetJsonPath, `${JSON.stringify(appsApiPayload, null, 2)}\n`);
writeFileEnsureDir(path.join(DIST_DIR, 'api/v1/apps.json'), `${JSON.stringify(appsApiPayload, null, 2)}\n`);

const benchmarksApiPayload = {
  schemaVersion: 1,
  license: 'CC-BY-4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'PaidAppHunt (https://paidapphunt.com/)',
  contact: CONTACT_EMAIL,
  dataDate,
  fxDate,
  majorMarkets: MAJOR_BENCHMARK_MARKETS,
  disclaimer: MANDATORY_DISCLAIMER,
  methodology: 'P25 / median / P75 quantiles computed from public Apple App Store paid:<genreId> RSS snapshots across tracked markets. Implied FX rates represent median local_price / usd_price per market.',
  markets: marketStats,
  categories: Object.fromEntries(
    genres.map((g) => {
      const bm = categoryBenchmarks[String(g.id)];
      return [g.slug, {
        id: g.id,
        name: g.name,
        zh: g.zh,
        majorMarkets: Object.fromEntries(MAJOR_BENCHMARK_MARKETS.map((cc) => [cc, bm.markets[cc]])),
      }];
    }),
  ),
};
writeFileEnsureDir(path.join(DIST_DIR, 'api/v1/benchmarks.json'), `${JSON.stringify(benchmarksApiPayload, null, 2)}\n`);

// dist/llms-full.txt (STRICT <= 100 KB / 102,400 bytes!)
const llmsHeader = `# PaidAppHunt — Full Machine-Readable Reference (llms-full.txt)

> PaidAppHunt (${SITE_URL}/) tracks Apple App Store Top Paid & Top Grossing charts across 40 countries daily.
> Snapshot: ${dataDate} (previous: ${prevDate || 'n/a'}, FX: ${fxDate}). License: CC BY 4.0 (cite PaidAppHunt & link to ${SITE_URL}/). Contact: ${CONTACT_EMAIL}.

## Honesty & Disclaimers
- ${MANDATORY_DISCLAIMER}
- Observed ranks, prices, and ratings come directly from public Apple App Store RSS feeds and iTunes Lookup API.
- Teardown revenue estimates are directional research signals, never audited developer earnings.
- PaidAppHunt is independent and not affiliated with Apple Inc.

## Canonical Routes & Feeds
- Globe UI: ${SITE_URL}/
- Top 500 Rankings (40 markets): ${SITE_URL}/rankings/
- Daily Ranking Reports: ${SITE_URL}/daily/
- Global PPP Pricing Generator: ${SITE_URL}/ppp/
- Pricing Benchmarks (P25/Median/P75): ${SITE_URL}/pricing-benchmarks/
- Paywall Index (${teardownDocs.length} teardowns): ${SITE_URL}/paywall/
- VS & Alternatives Hub: ${SITE_URL}/vs/
- Deep Teardowns (ZH): ${SITE_URL}/teardown/
- Category Hubs (14): ${SITE_URL}/category/
- Scenario Tags: ${SITE_URL}/tag/
- RSS Price Drops: ${SITE_URL}/rss/price-drops.xml
- RSS Chart Movers: ${SITE_URL}/rss/movers.xml
- Open API (Top 200 Apps JSON): ${SITE_URL}/api/v1/apps.json
- Open API (Benchmarks JSON): ${SITE_URL}/api/v1/benchmarks.json
- Monthly Open Snapshot CSV: ${SITE_URL}/data/paid-ios-apps-index-${datasetMonth}.csv
- Daily Diff Summary JSON: ${SITE_URL}/data/diff-summary.json
`;

const llmsAppsSection = [
  '',
  '## Top 50 Cross-Country Paid iOS Apps',
  'rank | app_id | name | developer | genre | us_usd | rating(cnt) | countries | min_max_usd | url | teardown',
  ...openApps.slice(0, 50).map((a) =>
    `${a.rank} | ${a.app_id} | ${a.name} | ${a.developer} | ${a.genre_name} | ${a.headline_price} | ${a.rating ?? '-'} (${a.rating_count}) | ${a.country_count}/40 | ${a.min_usd ?? '-'}-${a.max_usd ?? '-'} | ${a.app_url}${a.teardown_url ? ` | ${a.teardown_url}` : ''}`,
  ),
].join('\n');

const llmsMarketsSection = [
  '',
  '## 40-Country Storefront FX & Overall Paid Median Benchmarks',
  'cc | market | currency | fx_per_usd | p25_usd | median_usd | p75_usd | ppp_ratio | sample_n',
  ...orderedMarketCodes.map((cc) => {
    const ms = marketStats[cc];
    return `${cc.toUpperCase()} | ${ms.en} | ${ms.cur} | ${ms.fxPerUsd} | ${ms.overallP25 ?? '-'} | ${ms.overallMedianUsd} | ${ms.overallP75 ?? '-'} | ${ms.pppRatio} | ${ms.sampleSize}`;
  }),
].join('\n');

const llmsCategoriesSection = [
  '',
  '## 14 Category Median Benchmarks (USD equiv., US / JP / GB / DE / CN / TW / HK / KR / AU / FR)',
  'genre_id | slug | name | ' + MAJOR_BENCHMARK_MARKETS.map((c) => c.toUpperCase()).join(' | '),
  ...genres.map((g) => {
    const bm = categoryBenchmarks[String(g.id)];
    const vals = MAJOR_BENCHMARK_MARKETS.map((cc) => {
      const m = bm.markets[cc];
      return m?.median !== null && m?.median !== undefined ? `${m.median.toFixed(2)}(n=${m.n})` : '-';
    });
    return `${g.id} | ${g.slug} | ${g.name} | ${vals.join(' | ')}`;
  }),
].join('\n');

const llmsVerifiedComparisons = [
  '',
  '## Verified Pricing Model & Alternatives Guides (Thin-Content Gate Passed)',
  ...vsDirectory
    .filter((d) => d.passed)
    .map((d) => `- [${d.group}] ${d.title}: ${SITE_URL}${d.routePath}`),
].join('\n');

const llmsLatestTeardowns = [
  '',
  `## Latest Deep Teardowns (15 of ${teardownDocs.length}, full archive at ${SITE_URL}/teardown/)`,
  ...teardownDocs.slice(0, 15).map(
    (td) => `- ${td.appName} (${td.developer}, ${td.date}, ~${td.wordCount} chars): ${SITE_URL}/teardown/${td.slug}/`,
  ),
].join('\n');

let llmsFullText = `${llmsHeader}${llmsAppsSection}${llmsMarketsSection}${llmsCategoriesSection}${llmsVerifiedComparisons}${llmsLatestTeardowns}\n`;
if (Buffer.byteLength(llmsFullText, 'utf8') > MAX_LLMS_FULL_BYTES) {
  const lines = llmsFullText.split('\n');
  while (lines.length > 0 && Buffer.byteLength(lines.join('\n') + '\n', 'utf8') > MAX_LLMS_FULL_BYTES) {
    lines.pop();
  }
  llmsFullText = `${lines.join('\n')}\n`;
}
const llmsFullBytes = Buffer.byteLength(llmsFullText, 'utf8');
if (llmsFullBytes > MAX_LLMS_FULL_BYTES) {
  throw new Error(`llms-full.txt exceeded ${MAX_LLMS_FULL_BYTES} bytes (${llmsFullBytes})`);
}
writeFileEnsureDir(path.join(DIST_DIR, 'llms-full.txt'), llmsFullText);

// ---------------------------------------------------------------------------
// 8. Merge new indexable URLs into dist/sitemap.xml (excluding noindex!)
// ---------------------------------------------------------------------------

let existingXml = fs.existsSync(SITEMAP_FILE)
  ? fs.readFileSync(SITEMAP_FILE, 'utf8')
  : '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n';

const existingLocs = new Set();
for (const m of existingXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  existingLocs.add(m[1].trim());
}

const dedupedNewEntries = [];
for (const entry of newSitemapEntries) {
  if (existingLocs.has(entry.loc)) continue;
  existingLocs.add(entry.loc);
  dedupedNewEntries.push(entry);
}

if (dedupedNewEntries.length > 0) {
  const insertion = dedupedNewEntries.map((e) => `  <url>
    <loc>${escapeXml(e.loc)}</loc>
    <lastmod>${escapeXml(e.lastmod)}</lastmod>
    <changefreq>${escapeXml(e.changefreq)}</changefreq>
    <priority>${escapeXml(e.priority)}</priority>
  </url>`).join('\n');
  if (existingXml.includes('</urlset>')) {
    existingXml = existingXml.replace('</urlset>', `${insertion}\n</urlset>`);
  } else {
    existingXml += `\n${insertion}\n</urlset>\n`;
  }
  writeFileEnsureDir(SITEMAP_FILE, existingXml);
}

// ---------------------------------------------------------------------------
// Summary log
// ---------------------------------------------------------------------------

console.log(
  `build-growth: dataDate=${dataDate} prevDate=${prevDate} | ` +
    `diff={trueNew:${trueNewIds.length}, drops:${priceDrops.length}, rises:${priceRises.length}, movers:${movers.length}} | ` +
    `rss=2 | ppp={root:1, cats:${genres.length}, apps:${topPppApps.length}, benchmarks:1} | ` +
    `vs={total:${vsDirectory.length + 1}, indexable:${vsDirectory.filter((v) => v.passed).length + 1}, noindex:${thinContentLogs.length}} | ` +
    `paywall=1 (${teardownDocs.length} items) | openDataset=${openApps.length} | ` +
    `llms-full.txt=${llmsFullBytes} bytes | sitemapAdded=${dedupedNewEntries.length} totalUrls=${existingLocs.size}`,
);
