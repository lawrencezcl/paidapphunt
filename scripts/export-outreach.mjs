#!/usr/bin/env node
// scripts/export-outreach.mjs — PAH-06 (v2): founder outreach queue exporter.
//
// Finds "cross-border paid-chart hits made by indie developers" from
// public/data/global-charts.json and exports a CSV of outreach candidates:
//   - developer is NOT a big-corporation keyword (Google/Apple/Microsoft/…)
//   - charts in the Top Paid list (top 50) in >= 3 countries
//
// Output: dist-outreach.csv with columns
//   developer, app, countries, best_rank, contact_lead (supportUrl/artistUrl)
//
// Usage: npm run outreach

import fs from 'node:fs';
import path from 'node:path';

const DATA_FILE = path.resolve('public/data/global-charts.json');
const OUT_FILE = path.resolve('dist-outreach.csv');

// Minimum number of countries an app must chart in to qualify.
const MIN_COUNTRIES = Number(process.env.OUTREACH_MIN_COUNTRIES || 3);
// Only consider rows ranked within the top N of a paid chart.
const MAX_RANK = Number(process.env.OUTREACH_MAX_RANK || 50);

// Big-corporation developer keywords (case-insensitive) to exclude.
const BIG_CORP_KEYWORDS = [
  'google', 'apple', 'microsoft', 'meta', 'facebook', 'instagram', 'whatsapp',
  'tencent', 'netease', 'alibaba', 'baidu', 'bytedance', 'tiktok', 'kuaishou',
  'samsung', 'sony', 'nintendo', 'sega', 'ubisoft', 'electronic arts', 'ea sports',
  'activision', 'blizzard', 'supercell', 'mojang', 'epic games', 'roblox',
  'netflix', 'disney', 'amazon', 'spotify', 'openai', 'anthropic', 'zoom',
  'snap', 'pinterest', 'canva', 'adobe', 'autodesk', 'intuit', 'king.com',
  'voodoo', 'playrix', 'warner bros', 'warnerbros', ' paramount', 'comcast',
  'unilever', 'nestle', 'pepsi', 'coca-cola', 'mcdonald', 'verizon', 'at&t',
  'deutsche telekom', 'vivo', 'oppo', 'xiaomi', 'huawei', 'honor', 'lenovo',
];
const BIG_CORP_RE = new RegExp(BIG_CORP_KEYWORDS.map((k) => k.trim()).join('|'), 'i');

function csvEscape(value = '') {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${str}"`;
}

if (!fs.existsSync(DATA_FILE)) {
  console.error(`Missing dataset file: ${DATA_FILE}`);
  process.exit(1);
}

const snapshot = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const apps = snapshot.apps || {};
const markets = snapshot.markets || {};

// Aggregate paid-chart presence per app id.
const paidMap = new Map(); // appId -> { countries: Set, bestRank, prices[] }
for (const [countryKey, market] of Object.entries(markets)) {
  const charts = market?.charts || {};
  for (const [chartKey, rows] of Object.entries(charts)) {
    if (!chartKey.startsWith('paid:')) continue;
    for (const row of rows) {
      if (!row || row.r > MAX_RANK) continue;
      const prev = paidMap.get(String(row.id)) || { countries: new Set(), bestRank: Infinity, prices: [] };
      prev.countries.add(countryKey);
      prev.bestRank = Math.min(prev.bestRank, row.r);
      prev.prices.push(row.usd || 0);
      paidMap.set(String(row.id), prev);
    }
  }
}

// Build candidate rows: indie developer + cross-border reach.
const rows = [];
for (const [appId, agg] of paidMap) {
  if (agg.countries.size < MIN_COUNTRIES) continue;
  const meta = apps[appId];
  if (!meta) continue;
  const developer = String(meta.developer || '').trim();
  if (!developer || BIG_CORP_RE.test(developer)) continue;

  const countries = [...agg.countries].map((c) => c.toUpperCase()).sort().join(' ');
  const avgUsd = agg.prices.length
    ? (agg.prices.reduce((s, p) => s + p, 0) / agg.prices.length).toFixed(2)
    : '0.00';

  // Contact-discovery leads: store page (support/artist links live there).
  const storeUrl = meta.storeUrl || '';
  const contactLead = storeUrl
    ? `support/artist page via ${storeUrl} | lookup: https://itunes.apple.com/lookup?id=${appId}`
    : `lookup: https://itunes.apple.com/lookup?id=${appId}`;

  rows.push({
    developer,
    app: meta.name || appId,
    countries,
    countryCount: agg.countries.size,
    bestRank: agg.bestRank,
    avgUsd,
    contactLead,
  });
}

// Highest reach first, then best rank.
rows.sort((a, b) => b.countryCount - a.countryCount || a.bestRank - b.bestRank);

const headers = ['developer', 'app', 'countries', 'country_count', 'best_rank', 'avg_usd', 'contact_lead'];
const csv = [headers.join(','), ...rows.map((r) => [
  r.developer, r.app, r.countries, r.countryCount, r.bestRank, r.avgUsd, r.contactLead,
].map(csvEscape).join(','))].join('\n');

fs.writeFileSync(OUT_FILE, csv, 'utf8');
console.log(`Exported ${rows.length} indie outreach candidates (paid top ${MAX_RANK} in >=${MIN_COUNTRIES} countries) to ${OUT_FILE}`);
