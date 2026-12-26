#!/usr/bin/env node
/**
 * PaidAppHunt — Full-depth rankings builder (per-country Top 500 paid chart +
 * 14 category charts × 500 rows for all 40 storefronts).
 *
 * Why this exists
 * ---------------
 * Apple's public RSS feeds cap a single chart at ~100 rows. `fetch-global-charts.mjs`
 * stores the authoritative head (exact ranks 1..N, N≈90–100) plus a calibrated
 * Top-500 tail for `paid:all`. Category feeds were previously stored at ~100 rows
 * only, so category "Top 500" pages were impossible.
 *
 * This script materialises the full ranking dataset:
 *   - public/data/rankings/<cc>.json   (40 files: paid:all + 14 paid categories, 500 rows each)
 *   - public/data/rankings/index.json  (lightweight manifest for hubs / sitemap / checks)
 *
 * Honest provenance: every row carries `e` = 1 when the rank is a calibrated
 * estimate (tail), 0 when it is an exact Apple RSS rank. The tail is estimated
 * from (a) same-genre apps' overall rank in the same country's paid:all Top 500,
 * (b) same-genre chart position across the other 39 storefronts, calibrated
 * against the country's exact head. Estimates are directional, not official.
 *
 * Delta (`d`): day-over-day rank change (positive = moved up), against the
 * previous rankings/<cc>.json when present and against prev-charts.json for the
 * exact paid:all rows (which carry the fetcher's own delta). "new" is preserved
 * for newly charted apps; null/0 means no baseline.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA_DIR = path.join(ROOT, 'public/data');
const CHARTS_PATH = path.join(DATA_DIR, 'global-charts.json');
const PREV_PATH = path.join(DATA_DIR, 'prev-charts.json');
const OUT_DIR = path.join(DATA_DIR, 'rankings');
const OUT_INDEX = path.join(OUT_DIR, 'index.json');
const DEPTH = 500;
const FALLBACK_RATIO = 0.28;
const FORCE = process.argv.includes('--force');

const GENRES = [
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

const snapshot = JSON.parse(fs.readFileSync(CHARTS_PATH, 'utf8'));
const apps = snapshot.apps || {};
const markets = snapshot.markets || {};
const dataDate = snapshot.fetchedDate || new Date().toISOString().slice(0, 10);
const paidAllStats = (snapshot.paidAllStats && snapshot.paidAllStats.markets) || {};

function median(nums) {
  const a = nums.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function readPrevRankings(cc) {
  const p = path.join(OUT_DIR, `${cc}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (j && j.dataDate === dataDate) return j; // same-day rebuild: keep idempotent baseline
    return j;
  } catch {
    return null;
  }
}

function prevRankMap(prev, key) {
  const map = new Map();
  const chart = prev && prev.charts && prev.charts[key];
  if (!chart || !Array.isArray(chart.rows)) return map;
  for (const row of chart.rows) {
    // [r, id, p, usd, d, e]
    map.set(String(row[1]), Number(row[0]));
  }
  return map;
}

// Cross-country genre pool (exact heads only) used to estimate each country's tail.
const globalGenrePool = new Map(); // genreId -> Map(id -> { ranks: number[], countries: number })
for (const g of GENRES) {
  const pool = new Map();
  for (const [cc, market] of Object.entries(markets)) {
    const rows = (market.charts || {})[`paid:${g.id}`] || [];
    for (const row of rows) {
      const id = String(row.id);
      let rec = pool.get(id);
      if (!rec) {
        rec = { ranks: [], countries: 0 };
        pool.set(id, rec);
      }
      rec.ranks.push(Number(row.r));
      rec.countries += 1;
    }
  }
  globalGenrePool.set(g.id, pool);
}

const prevSnapshot = fs.existsSync(PREV_PATH) ? safeJson(PREV_PATH) : null;

function safeJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const manifestMarkets = [];
let totalRows = 0;
let totalOfficial = 0;
let totalEstimated = 0;
let marketsShort = 0;

for (const [cc, market] of Object.entries(markets)) {
  // Idempotent: keep an existing same-day market file untouched (rebuilt only with --force)
  if (!FORCE && fs.existsSync(path.join(OUT_DIR, `${cc}.json`))) {
    const ex = safeJson(path.join(OUT_DIR, `${cc}.json`));
    if (ex && ex.dataDate === dataDate && ex.depth === DEPTH && ex.charts) {
      let mt = 0;
      let mo = 0;
      const chartsM = {};
      for (const [k, v] of Object.entries(ex.charts)) {
        const n = Array.isArray(v.rows) ? v.rows.length : 0;
        mt += n;
        mo += Math.min(n, Number(v.official) || 0);
        chartsM[k] = { total: n, official: v.official, ...(v.bounded ? { bounded: true } : {}) };
      }
      totalRows += mt;
      totalOfficial += mo;
      totalEstimated += mt - mo;
      manifestMarkets.push({
        code: ex.code || cc,
        zh: ex.zh || market.zh || cc.toUpperCase(),
        en: ex.en || market.en || cc.toUpperCase(),
        cur: ex.cur || market.cur || 'USD',
        totalRows: mt,
        officialRows: mo,
        charts: chartsM,
      });
      continue;
    }
  }
  const prev = readPrevRankings(cc);
  const paidAll = (market.charts || {})['paid:all'] || [];
  const stat = paidAllStats[cc] || {};
  const exactAll = Number.isFinite(Number(stat.exact)) ? Number(stat.exact) : Math.min(100, paidAll.length);
  const paidAllMap = new Map();
  for (const row of paidAll) paidAllMap.set(String(row.id), row);

  const chartsOut = {};
  let marketOfficial = 0;
  let marketTotal = 0;

  // ---- paid:all (already assembled to 500 by the fetcher) ----
  {
    const rows = [];
    for (const row of paidAll.slice(0, DEPTH)) {
      const r = Number(row.r);
      const e = r > exactAll ? 1 : 0;
      rows.push([r, String(row.id), row.p || '', Number(row.usd) || 0, typeof row.d === 'number' ? row.d : row.d === 'new' ? 'new' : null, e]);
    }
    chartsOut['paid:all'] = { official: Math.min(exactAll, rows.length), rows };
    marketOfficial += Math.min(exactAll, rows.length);
    marketTotal += rows.length;
  }

  // ---- 14 paid category charts, each to DEPTH rows ----
  for (const g of GENRES) {
    const key = `paid:${g.id}`;
    const exactRows = ((market.charts || {})[key] || []).slice(0, DEPTH);
    const exactIds = new Set(exactRows.map((r) => String(r.id)));
    const n = exactRows.length;
    const rows = [];
    for (const row of exactRows) {
      const r = Number(row.r);
      rows.push([r, String(row.id), row.p || '', Number(row.usd) || 0, typeof row.d === 'number' ? row.d : row.d === 'new' ? 'new' : null, 0]);
    }

    if (n < DEPTH) {
      // calibration ratio (genre rank / overall rank) learned from this country's exact pairs
      const ratios = [];
      for (const row of exactRows) {
        const allRow = paidAllMap.get(String(row.id));
        if (allRow && Number(allRow.r) > 0) {
          ratios.push(Number(row.r) / Number(allRow.r));
        }
      }
      const ratio = clamp(median(ratios) ?? FALLBACK_RATIO, 0.06, 1.25);

      const pool = globalGenrePool.get(g.id) || new Map();
      const candidates = [];
      const seen = new Set(exactIds);

      for (const [id, rec] of pool.entries()) {
        if (seen.has(id)) continue;
        seen.add(id);
        const allRow = paidAllMap.get(id);
        const app = apps[id];
        let est = null;
        if (allRow && Number(allRow.r) > 0) {
          // Same country's overall Top-500 gives the strongest local signal.
          const fromAll = Math.max(n + 0.5, Number(allRow.r) * ratio * 1.06);
          est = fromAll;
        }
        const otherRanks = rec.ranks.filter((x) => x > n); // ranks ≤ n only meaningful in exact countries
        if (otherRanks.length) {
          const mOther = median(otherRanks);
          est = est == null ? mOther : est * 0.62 + mOther * 0.38;
        }
        if (est == null) est = 450 + (rec.countries ? 0 : 0);
        candidates.push({
          id,
          est,
          reach: rec.countries,
          rc: Number(app && app.ratingCount) || 0,
        });
      }

      // Fallback: same-genre apps present in this country's overall Top 500 but not in any genre feed.
      if (candidates.length < DEPTH - n) {
        for (const row of paidAll) {
          const id = String(row.id);
          if (seen.has(id)) continue;
          const app = apps[id];
          if (!app || String(app.genreId) !== g.id) continue;
          seen.add(id);
          candidates.push({
            id,
            est: Math.max(n + 0.5, Number(row.r) * (ratio || FALLBACK_RATIO) * 1.3),
            reach: 1,
            rc: Number(app.ratingCount) || 0,
          });
        }
      }

      candidates.sort(
        (a, b) => a.est - b.est || b.reach - a.reach || b.rc - a.rc || a.id.localeCompare(b.id),
      );

      const prevMap = prevRankMap(prev, key);
      const need = DEPTH - n;
      const picked = candidates.slice(0, need);
      const bounded = picked.length < need;
      if (bounded) marketsShort += 1;

      let next = n + 1;
      for (const c of picked) {
        const allRow = paidAllMap.get(c.id);
        const app = apps[c.id];
        let p = '$0.00';
        let usd = 0;
        if (allRow) {
          p = allRow.p || '';
          usd = Number(allRow.usd) || 0;
        } else if (app) {
          usd = Number(app.usPrice) || 0;
          p = app.usFormattedPrice || (usd ? `$${usd.toFixed(2)}` : '');
        }
        const prevRank = prevMap.get(c.id);
        const d = prevRank != null ? prevRank - next : null;
        rows.push([next, c.id, p, Math.round(usd * 100) / 100, d, 1]);
        next += 1;
      }
    }

    chartsOut[key] = { official: Math.min(n, rows.length), rows, ...(rows.length < DEPTH ? { bounded: true } : {}) };
    marketOfficial += Math.min(n, rows.length);
    marketTotal += rows.length;
  }

  const out = {
    schema: 1,
    code: cc,
    zh: market.zh || cc.toUpperCase(),
    en: market.en || cc.toUpperCase(),
    cur: market.cur || 'USD',
    dataDate,
    generatedAt: new Date().toISOString(),
    depth: DEPTH,
    charts: chartsOut,
  };
  fs.writeFileSync(path.join(OUT_DIR, `${cc}.json`), JSON.stringify(out), 'utf8');
  totalRows += marketTotal;
  totalOfficial += marketOfficial;
  totalEstimated += marketTotal - marketOfficial;

  manifestMarkets.push({
    code: cc,
    zh: out.zh,
    en: out.en,
    cur: out.cur,
    totalRows: marketTotal,
    officialRows: marketOfficial,
    charts: Object.fromEntries(
      Object.entries(chartsOut).map(([k, v]) => [k, { total: v.rows.length, official: v.official, ...(v.bounded ? { bounded: true } : {}) }]),
    ),
  });
}

const prevIndex = safeJson(OUT_INDEX);
const manifest = {
  schema: 1,
  dataDate,
  generatedAt:
    prevIndex && prevIndex.dataDate === dataDate && prevIndex.generatedAt
      ? prevIndex.generatedAt
      : new Date().toISOString(),
  depth: DEPTH,
  markets: manifestMarkets.length,
  totalRows,
  officialRows: totalOfficial,
  estimatedRows: totalEstimated,
  genres: GENRES,
  marketList: manifestMarkets,
};
fs.writeFileSync(OUT_INDEX, JSON.stringify(manifest), 'utf8');

console.log(
  `build-rankings: ${manifestMarkets.length} markets · ${totalRows} rows (${totalOfficial} exact / ${totalEstimated} estimated) · depth=${DEPTH} × (paid:all + ${GENRES.length} categories) · shortMarkets=${marketsShort} · ${dataDate}`,
);
if (marketsShort > 0) {
  const boundedList = manifestMarkets.flatMap((m) =>
    Object.entries(m.charts)
      .filter(([, c]) => c.bounded)
      .map(([k, c]) => `${m.code}:${k}=${c.total}`),
  );
  console.warn(
    `build-rankings: ${boundedList.length} chart(s) bounded by tracked paid-app universe (<${DEPTH}): ${boundedList.slice(0, 6).join(", ")}${boundedList.length > 6 ? " …" : ""}`,
  );
}
