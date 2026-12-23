import fs from 'node:fs';
import path from 'node:path';

/**
 * PaidAppHunt v2 — Daily Global Apple App Store Collector
 *
 * Pulls live RSS rankings across 40 countries spanning 6 continents,
 * normalized by canonical Apple genreId (avoiding localized genre names),
 * enriched with official 512px icons, ratings, sizes & release dates via
 * iTunes Lookup (with per-storefront fallback for local-only apps), and
 * diffs against the previous daily snapshot for real rankDelta / ratingDelta.
 *
 * v2.1 (data layer upgrade):
 *   - Per-country Top-500 paid charts. Apple's public endpoints cap a single
 *     feed at ~100 rows, so `paid:all` is assembled as a merge:
 *       1. Authoritative Top ~100 from itunes.apple.com RSS (exact ranks).
 *       2. Tail up to 500 built from the 14 per-country category feeds plus,
 *       3. when reachable, rss.applemarketingtools.com/api/v2 with limit=500
 *          (tried first; falls back silently where the endpoint 500s).
 *     Tail ranks are calibrated estimates (genre-anchored interpolation) and
 *     the per-country composition is recorded in payload.paidAllStats.
 *   - Per-country category coverage: every country now fetches all 14 paid
 *     category charts (paid:<genreId>), previously Tier-1 markets only / 8.
 */

export const COUNTRIES = [
  // North America
  { code: 'us', iso: '840', region: 'na', zh: '美国', en: 'United States', lat: 38.5, lon: -97.0, cur: 'USD' },
  { code: 'ca', iso: '124', region: 'na', zh: '加拿大', en: 'Canada', lat: 56.1, lon: -106.3, cur: 'CAD' },
  { code: 'mx', iso: '484', region: 'na', zh: '墨西哥', en: 'Mexico', lat: 23.6, lon: -102.5, cur: 'MXN' },
  // Latin America
  { code: 'br', iso: '076', region: 'latam', zh: '巴西', en: 'Brazil', lat: -14.2, lon: -51.9, cur: 'BRL' },
  { code: 'ar', iso: '032', region: 'latam', zh: '阿根廷', en: 'Argentina', lat: -38.4, lon: -63.6, cur: 'USD' },
  { code: 'cl', iso: '152', region: 'latam', zh: '智利', en: 'Chile', lat: -35.7, lon: -71.5, cur: 'CLP' },
  { code: 'co', iso: '170', region: 'latam', zh: '哥伦比亚', en: 'Colombia', lat: 4.6, lon: -74.3, cur: 'COP' },
  // Europe
  { code: 'gb', iso: '826', region: 'eu', zh: '英国', en: 'United Kingdom', lat: 54.0, lon: -2.0, cur: 'GBP' },
  { code: 'de', iso: '276', region: 'eu', zh: '德国', en: 'Germany', lat: 51.1, lon: 10.4, cur: 'EUR' },
  { code: 'fr', iso: '250', region: 'eu', zh: '法国', en: 'France', lat: 46.2, lon: 2.2, cur: 'EUR' },
  { code: 'it', iso: '380', region: 'eu', zh: '意大利', en: 'Italy', lat: 41.8, lon: 12.5, cur: 'EUR' },
  { code: 'es', iso: '724', region: 'eu', zh: '西班牙', en: 'Spain', lat: 40.4, lon: -3.7, cur: 'EUR' },
  { code: 'nl', iso: '528', region: 'eu', zh: '荷兰', en: 'Netherlands', lat: 52.1, lon: 5.2, cur: 'EUR' },
  { code: 'se', iso: '752', region: 'eu', zh: '瑞典', en: 'Sweden', lat: 60.1, lon: 18.6, cur: 'SEK' },
  { code: 'no', iso: '578', region: 'eu', zh: '挪威', en: 'Norway', lat: 60.5, lon: 8.5, cur: 'NOK' },
  { code: 'dk', iso: '208', region: 'eu', zh: '丹麦', en: 'Denmark', lat: 56.2, lon: 9.5, cur: 'DKK' },
  { code: 'fi', iso: '246', region: 'eu', zh: '芬兰', en: 'Finland', lat: 61.9, lon: 25.7, cur: 'EUR' },
  { code: 'ch', iso: '756', region: 'eu', zh: '瑞士', en: 'Switzerland', lat: 46.8, lon: 8.2, cur: 'CHF' },
  { code: 'at', iso: '040', region: 'eu', zh: '奥地利', en: 'Austria', lat: 47.5, lon: 14.5, cur: 'EUR' },
  { code: 'pt', iso: '620', region: 'eu', zh: '葡萄牙', en: 'Portugal', lat: 39.4, lon: -8.2, cur: 'EUR' },
  { code: 'pl', iso: '616', region: 'eu', zh: '波兰', en: 'Poland', lat: 51.9, lon: 19.1, cur: 'PLN' },
  { code: 'ie', iso: '372', region: 'eu', zh: '爱尔兰', en: 'Ireland', lat: 53.4, lon: -8.2, cur: 'EUR' },
  // Middle East & Africa
  { code: 'ae', iso: '784', region: 'mea', zh: '阿联酋', en: 'UAE', lat: 23.4, lon: 53.8, cur: 'AED' },
  { code: 'sa', iso: '682', region: 'mea', zh: '沙特', en: 'Saudi Arabia', lat: 23.8, lon: 45.0, cur: 'SAR' },
  { code: 'il', iso: '376', region: 'mea', zh: '以色列', en: 'Israel', lat: 31.0, lon: 34.8, cur: 'ILS' },
  { code: 'za', iso: '710', region: 'mea', zh: '南非', en: 'South Africa', lat: -30.5, lon: 22.9, cur: 'ZAR' },
  // Asia-Pacific
  { code: 'cn', iso: '156', region: 'apac', zh: '中国大陆', en: 'China', lat: 35.8, lon: 104.2, cur: 'CNY' },
  { code: 'hk', iso: '344', region: 'apac', zh: '中国香港', en: 'Hong Kong', lat: 22.3, lon: 114.2, cur: 'HKD' },
  { code: 'tw', iso: '158', region: 'apac', zh: '中国台湾', en: 'Taiwan', lat: 23.7, lon: 121.0, cur: 'TWD' },
  { code: 'jp', iso: '392', region: 'apac', zh: '日本', en: 'Japan', lat: 36.2, lon: 138.2, cur: 'JPY' },
  { code: 'kr', iso: '410', region: 'apac', zh: '韩国', en: 'South Korea', lat: 36.5, lon: 127.8, cur: 'KRW' },
  { code: 'sg', iso: '702', region: 'apac', zh: '新加坡', en: 'Singapore', lat: 1.35, lon: 103.8, cur: 'SGD' },
  { code: 'in', iso: '356', region: 'apac', zh: '印度', en: 'India', lat: 20.6, lon: 78.9, cur: 'INR' },
  { code: 'id', iso: '360', region: 'apac', zh: '印尼', en: 'Indonesia', lat: -0.8, lon: 113.9, cur: 'IDR' },
  { code: 'th', iso: '764', region: 'apac', zh: '泰国', en: 'Thailand', lat: 15.8, lon: 100.9, cur: 'THB' },
  { code: 'vn', iso: '704', region: 'apac', zh: '越南', en: 'Vietnam', lat: 14.0, lon: 108.3, cur: 'VND' },
  { code: 'my', iso: '458', region: 'apac', zh: '马来西亚', en: 'Malaysia', lat: 4.2, lon: 101.9, cur: 'MYR' },
  { code: 'ph', iso: '608', region: 'apac', zh: '菲律宾', en: 'Philippines', lat: 12.8, lon: 121.8, cur: 'PHP' },
  { code: 'au', iso: '036', region: 'apac', zh: '澳大利亚', en: 'Australia', lat: -25.2, lon: 133.7, cur: 'AUD' },
  { code: 'nz', iso: '554', region: 'apac', zh: '新西兰', en: 'New Zealand', lat: -40.9, lon: 174.9, cur: 'NZD' },
];

/**
 * The 14 paid category charts fetched for EVERY country (40 x 14 = 560 feeds).
 * Also the union pool that extends each country's paid:all chart to Top 500.
 */
export const CATEGORY_GENRES = [
  { id: '6007', name: 'Productivity' },
  { id: '6002', name: 'Utilities' },
  { id: '6008', name: 'Photo & Video' },
  { id: '6013', name: 'Health & Fitness' },
  { id: '6000', name: 'Business' },
  { id: '6015', name: 'Finance' },
  { id: '6011', name: 'Music' },
  { id: '6017', name: 'Education' },
  { id: '6014', name: 'Games' },
  { id: '6016', name: 'Entertainment' },
  { id: '6012', name: 'Lifestyle' },
  { id: '6018', name: 'Books' },
  { id: '6005', name: 'Social Networking' },
  { id: '6001', name: 'Weather' },
];

export const TIER1_MARKETS = new Set(['us', 'jp', 'de', 'gb', 'fr', 'ch', 'se', 'cn', 'tw', 'hk', 'kr', 'br', 'au', 'sg']);

const PAID_ALL_DEPTH = 500; // target rows per country paid:all chart (as available)
const RSS_LIMIT = 200; // request width; Apple RSS returns at most ~100-200 rows per feed
const GENRE_CHART_ROWS = 100; // rows stored per per-country category chart
const FEED_CONCURRENCY = 4; // conservative: avoids Apple RSS throttling observed at 8+
const FEED_PACING_MS = [250, 150]; // random delay window between individual requests per worker
const ENRICH_BUDGET = (() => {
  const raw = process.env.ENRICH_BUDGET;
  if (raw == null || raw === '') return Infinity;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : Infinity;
})(); // default: enrich ALL unique apps (override via ENRICH_BUDGET env)
const CACHE_MAX_AGE_MS = (Number(process.env.CACHE_MAX_AGE_DAYS) || 7) * 24 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 15 * 1024 * 1024; // snapshot size guard

// Approximate static FX table to USD for cross-market comparability (updated periodically; local price string is always preserved verbatim)
const FX_TO_USD = {
  USD: 1, CAD: 0.72, MXN: 0.05, BRL: 0.17, CLP: 0.00105, COP: 0.00024,
  GBP: 1.26, EUR: 1.05, SEK: 0.091, NOK: 0.09, DKK: 0.141, CHF: 1.12, PLN: 0.245,
  AED: 0.272, SAR: 0.267, ILS: 0.275, ZAR: 0.055,
  CNY: 0.138, HKD: 0.128, TWD: 0.031, JPY: 0.0065, KRW: 0.0007, SGD: 0.74,
  INR: 0.0118, IDR: 0.000062, THB: 0.029, VND: 0.000039, MYR: 0.224, PHP: 0.017,
  AUD: 0.63, NZD: 0.57,
};

const DATA_DIR = path.resolve('public/data');
const OUT_CHARTS = path.join(DATA_DIR, 'global-charts.json');
const PREV_CHARTS = path.join(DATA_DIR, 'prev-charts.json');
const OUT_HISTORY = path.join(DATA_DIR, 'sync-history.json');

async function fetchJson(url, timeoutMs = 10000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'PaidAppHunt/2.0' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        if (attempt === 0 && res.status >= 500) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return null;
      }
      return await res.json();
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 300));
    }
  }
  return null;
}

/** Raw XML fetch (Apple RSS /xml variant). Returns text or null. */
async function fetchXml(url, timeoutMs = 12000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/xml', 'User-Agent': 'PaidAppHunt/2.0' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        if (attempt === 0 && res.status >= 500) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return null;
      }
      return await res.text();
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 300));
    }
  }
  return null;
}

function toUsd(amount, currency) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const fx = FX_TO_USD[String(currency || 'USD').toUpperCase()] ?? 1;
  return Number((n * fx).toFixed(2));
}

function upgradeIcon(url) {
  if (!url) return '';
  return String(url).replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/256x256bb.jpg');
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
  return results;
}

/** Minimal XML text extraction (Apple RSS feeds are flat <entry> structures). */
function xmlEntries(xmlText) {
  const out = [];
  const entryBlocks = xmlText.split(/<entry>/).slice(1);
  for (const block of entryBlocks) {
    const body = block.split('</entry>')[0] || '';
    const pick = (tag) => {
      const m = body.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      if (!m) return '';
      return String(m[1])
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .trim();
    };
    const idMatch = body.match(/<id[^>]*>([^<]*)<\/id>/);
    const imIdMatch = body.match(/im:id="(\d+)"/);
    const priceMatch = body.match(/<im:price[^>]*>([\s\S]*?)<\/im:price>/);
    const priceAttrs = {};
    const priceTag = body.match(/<im:price([^>]*)>/);
    if (priceTag) {
      for (const a of priceTag[1].matchAll(/(\w[\w-]*)="([^"]*)"/g)) priceAttrs[a[1]] = a[2];
    }
    const catMatch = body.match(/<category([^>]*)>/);
    const catAttrs = {};
    if (catMatch) {
      for (const a of catMatch[1].matchAll(/(\w[\w-]*)="([^"]*)"/g)) catAttrs[a[1]] = a[2];
    }
    const images = [...body.matchAll(/<im:image[^>]*>([\s\S]*?)<\/im:image>/g)].map((m) => m[1]);
    const linkMatch = body.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/) || body.match(/<link[^>]*href="([^"]+)"/);
    out.push({
      id: { attributes: { 'im:id': imIdMatch ? imIdMatch[1] : (idMatch ? String(idMatch[1]).trim() : '') } },
      'im:name': { label: pick('im:name') },
      'im:artist': { label: pick('im:artist') },
      'im:price': { label: pick('im:price'), attributes: priceAttrs },
      'im:image': images.map((label) => ({ label })),
      link: linkMatch ? [{ attributes: { href: linkMatch[1] } }] : undefined,
      category: catAttrs['im:id'] ? { attributes: catAttrs } : undefined,
    });
  }
  return out.filter((e) => e.id.attributes['im:id']);
}

async function fetchRss(countryCode, spec) {
  const genrePart = spec.genre ? `/genre=${spec.genre}` : '';
  const urlBase = `https://itunes.apple.com/${countryCode}/rss/${spec.feed}/limit=${spec.limit}${genrePart}`;
  // XML endpoint first: empirically more resilient than /json against 403 throttling
  const xmlRes = await fetchXml(`${urlBase}/xml`, 12000);
  if (xmlRes) {
    const raw = xmlEntries(xmlRes);
    if (raw.length > 0) return normalizeEntries(raw, countryCode, spec);
  }
  const json = await fetchJson(`${urlBase}/json`);
  const raw = json?.feed?.entry;
  if (!Array.isArray(raw)) return [];
  return normalizeEntries(raw, countryCode, spec);
}

function normalizeEntries(raw, countryCode, spec) {
  return raw.slice(0, spec.limit).map((e, i) => {
    const id = String(e?.id?.attributes?.['im:id'] || '');
    const priceAttr = e?.['im:price']?.attributes || {};
    const amount = Number(priceAttr.amount || 0);
    const currency = String(priceAttr.currency || 'USD');
    const images = Array.isArray(e?.['im:image']) ? e['im:image'] : [];
    const iconRaw = images[images.length - 1]?.label || '';
    const link = Array.isArray(e?.link) ? e.link[0]?.attributes?.href : e?.link?.attributes?.href;
    const genreId = String(e?.category?.attributes?.['im:id'] || spec.genre || '');
    return {
      rank: i + 1,
      id,
      name: String(e?.['im:name']?.label || '').trim(),
      developer: String(e?.['im:artist']?.label || '').trim(),
      priceLabel: String(e?.['im:price']?.label || '').trim(),
      priceAmount: amount,
      currency,
      priceUsd: toUsd(amount, currency),
      genreId,
      icon: upgradeIcon(iconRaw),
      storeUrl: link || (id ? `https://apps.apple.com/${countryCode}/app/id${id}` : ''),
    };
  }).filter((row) => row.id && row.name);
}

/**
 * Newer Apple Marketing Tools feed. Supports large limits on paper; in
 * practice it often caps/errors above 100 — callers must treat null/short
 * results as "endpoint unavailable" and fall back to the RSS merge path.
 */
async function fetchAmt(countryCode, chartName, limit) {
  const url = `https://rss.applemarketingtools.com/api/v2/${countryCode}/apps/${chartName}/${limit}/apps.json`;
  const json = await fetchJson(url, 12000);
  const results = json?.feed?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  return results.map((r, i) => ({
    rank: i + 1,
    id: String(r?.id || ''),
    name: String(r?.name || '').trim(),
    developer: String(r?.artistName || '').trim(),
    priceLabel: '',
    priceAmount: 0,
    currency: 'USD',
    priceUsd: 0,
    genreId: String((Array.isArray(r?.genres) && r.genres[0]) || ''),
    icon: upgradeIcon(r?.artworkUrl100 || ''),
    storeUrl: String(r?.url || ''),
  })).filter((row) => row.id && row.name);
}

/**
 * Merge a country's paid:all chart up to `targetDepth` rows.
 *
 * 1. `rssRows` (itunes RSS, ~100 rows) keep their exact ranks 1..N.
 * 2. Tail candidates come from per-genre charts (genre rank) and the AMT
 *    top-paid feed (amt rank). Each candidate gets an estimated global rank:
 *      - genre feeds are calibrated against their apps that DO appear in
 *        rssRows (piecewise-linear genre-rank -> global-rank interpolation,
 *        extrapolated past the last anchor);
 *      - AMT positions are used directly (its ordering is Apple's own).
 * 3. Candidates are sorted by estimated rank and appended as N+1..N+K.
 *
 * Estimated tail rows are flagged `estimated: true` (dropped by the compact
 * serializer) and counted in the returned stats for honest reporting.
 */
function mergePaidAllChart(rssRows, amtRows, genreCharts, targetDepth) {
  const nGenres = Math.max(1, genreCharts.size);
  const byId = new Map();
  for (const row of rssRows) byId.set(row.id, { ...row, exactRank: row.rank });
  const nExact = rssRows.length;

  const estById = new Map();
  const amtIdSet = new Set();
  const genreIdSet = new Set();

  const addCandidate = (id, est, seedRow, sourceSet) => {
    const e = Math.max(nExact + 1, est);
    if (!estById.has(id) || e < estById.get(id)) estById.set(id, e);
    if (!byId.has(id) && seedRow) byId.set(id, { ...seedRow, rank: 0 });
    sourceSet.add(id);
  };

  for (const rows of genreCharts.values()) {
    const anchors = [];
    for (const r of rows) {
      const exact = byId.get(r.id)?.exactRank;
      if (exact) anchors.push({ rg: r.rank, gr: exact });
    }
    anchors.sort((a, b) => a.rg - b.rg);
    const uniq = anchors.filter((a, i) => i === 0 || a.rg !== anchors[i - 1].rg);
    const slope = uniq.length >= 2
      ? Math.max(1, (uniq[uniq.length - 1].gr - uniq[0].gr) / Math.max(1, uniq[uniq.length - 1].rg - uniq[0].rg))
      : nGenres;
    const first = uniq[0];
    const last = uniq[uniq.length - 1];

    for (const r of rows) {
      if (byId.get(r.id)?.exactRank) continue;
      let est;
      if (!first) {
        est = nExact + 1 + (r.rank - 1) * nGenres;
      } else if (r.rank > last.rg) {
        est = last.gr + (r.rank - last.rg) * slope;
      } else if (r.rank < first.rg) {
        est = first.gr - (first.rg - r.rank) * 2;
      } else {
        let lo = first;
        let hi = last;
        for (let i = 0; i < uniq.length - 1; i++) {
          if (r.rank >= uniq[i].rg && r.rank <= uniq[i + 1].rg) {
            lo = uniq[i];
            hi = uniq[i + 1];
            break;
          }
        }
        est = hi.rg === lo.rg ? lo.gr : lo.gr + ((r.rank - lo.rg) * (hi.gr - lo.gr)) / (hi.rg - lo.rg);
      }
      addCandidate(r.id, est, r, genreIdSet);
    }
  }

  if (Array.isArray(amtRows)) {
    for (const r of amtRows) {
      if (byId.get(r.id)?.exactRank) continue;
      addCandidate(r.id, r.rank, r, amtIdSet);
    }
  }

  const tailBudget = Math.max(0, targetDepth - nExact);
  const tail = [...estById.entries()]
    .map(([id, est]) => ({ id, est }))
    .sort((a, b) => a.est - b.est || a.id.localeCompare(b.id))
    .slice(0, tailBudget);

  const rows = rssRows.map((r) => ({ ...r }));
  let tailFromAmt = 0;
  let tailFromGenre = 0;
  for (const t of tail) {
    const src = byId.get(t.id) || {
      id: t.id, name: '', developer: '', priceLabel: '', priceAmount: 0,
      currency: 'USD', priceUsd: 0, genreId: '', icon: '', storeUrl: '',
    };
    if (amtIdSet.has(t.id) && !genreIdSet.has(t.id)) tailFromAmt += 1;
    else tailFromGenre += 1;
    rows.push({ ...src, id: t.id, rank: nExact + rows.length - nExact + 1, estimated: true });
  }

  return {
    rows,
    stats: { exact: nExact, amtTail: tailFromAmt, genreTail: tailFromGenre, total: rows.length },
  };
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readBaselineSnapshot(todayDate) {
  const latest = readJsonSafe(OUT_CHARTS);
  const prev = readJsonSafe(PREV_CHARTS);
  if (latest && latest.markets && latest.apps && latest.fetchedDate !== todayDate) {
    return { baseline: latest, rotateLatest: true };
  }
  if (prev && prev.markets && prev.apps) {
    return { baseline: prev, rotateLatest: false };
  }
  return { baseline: null, rotateLatest: false };
}

async function fetchLookupBatch(ids, countryCode) {
  const map = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const url = `https://itunes.apple.com/lookup?id=${chunk.join(',')}&country=${countryCode}`;
    const json = await fetchJson(url, 12000);
    for (const item of json?.results || []) {
      if (!item?.trackId) continue;
      map.set(String(item.trackId), item);
    }
    if (i + 80 < ids.length) await new Promise((r) => setTimeout(r, 120));
  }
  return map;
}

function isSnapshotFresh(snapshot, nowMs, maxAgeMs = CACHE_MAX_AGE_MS) {
  if (!snapshot?.fetchedAt || !snapshot?.apps) return false;
  const ts = Date.parse(snapshot.fetchedAt);
  return Number.isFinite(ts) && nowMs - ts >= 0 && nowMs - ts <= maxAgeMs;
}

function getBestNonUsStorefront(id, markets, fallbackCountry) {
  let bestCc = null;
  let bestScore = Infinity;
  for (const [cc, market] of Object.entries(markets)) {
    if (cc === 'us') continue;
    for (const [chartKey, rows] of Object.entries(market.charts || {})) {
      const row = rows.find((r) => r.id === id);
      if (!row) continue;
      // Prefer exact paid:all rank, then category paid ranks, then other charts.
      const weight = chartKey === 'paid:all' ? 0 : chartKey.startsWith('paid:') ? 50 : 200;
      const score = Number(row.rank || row.r || 9999) + weight;
      if (score < bestScore) {
        bestScore = score;
        bestCc = cc;
      }
    }
  }
  if (bestCc) return bestCc;
  return fallbackCountry && fallbackCountry !== 'us' ? fallbackCountry : null;
}

async function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log([
      'Usage: node scripts/fetch-global-charts.mjs [--cache] [--help]',
      '',
      'Options:',
      '  --cache   Reuse Lookup metadata from snapshots <= 7 days old when hasLookup && ratingCount > 0',
      '  --help    Show this help message and exit',
      '',
      'Env vars:',
      '  ENRICH_BUDGET       Max unique apps to enrich via iTunes Lookup (default: Infinity)',
      '  CACHE_MAX_AGE_DAYS  Max age in days for incremental cache & transient fallback (default: 7)',
    ].join('\n'));
    return;
  }
  const useCache = process.argv.includes('--cache');
  const t0 = Date.now();
  const fetchedAt = new Date().toISOString();
  const fetchedDate = fetchedAt.slice(0, 10);
  const { baseline: prev, rotateLatest: isFreshDay } = readBaselineSnapshot(fetchedDate);
  const latestSnapshot = readJsonSafe(OUT_CHARTS);
  const cacheSource = isSnapshotFresh(latestSnapshot, t0)
    ? latestSnapshot
    : isSnapshotFresh(prev, t0)
      ? prev
      : null;

  // Build fetch task queue across all 40 countries
  const tasks = [];
  for (const country of COUNTRIES) {
    // Authoritative paid:all head from classic RSS (~100 rows with local prices)
    tasks.push({ country: country.code, spec: { key: 'paid:all', feed: 'toppaidapplications', genre: null, limit: RSS_LIMIT } });
    // Opportunistic deep Top-500 from the newer Apple Marketing Tools endpoint
    tasks.push({ country: country.code, spec: { key: '__amt:paid', amt: 'top-paid', limit: PAID_ALL_DEPTH } });
    tasks.push({ country: country.code, spec: { key: 'grossing:all', feed: 'topgrossingapplications', genre: null, limit: 15 } });
    // Per-country category feeds: 14 paid charts for every market
    for (const genre of CATEGORY_GENRES) {
      tasks.push({ country: country.code, spec: { key: `paid:${genre.id}`, feed: 'toppaidapplications', genre: genre.id, limit: RSS_LIMIT } });
    }
    if (TIER1_MARKETS.has(country.code)) {
      tasks.push({ country: country.code, spec: { key: 'grossing:6007', feed: 'topgrossingapplications', genre: '6007', limit: 10 } });
      tasks.push({ country: country.code, spec: { key: 'free:all', feed: 'topfreeapplications', genre: null, limit: 10 } });
    }
  }
  const rssTaskCount = tasks.filter((t) => !t.spec.amt).length;

  console.log(`Fetching ${tasks.length} live feeds (${rssTaskCount} RSS + ${tasks.length - rssTaskCount} AMT) across ${COUNTRIES.length} countries...`);
  const markets = {};
  for (const c of COUNTRIES) {
    markets[c.code] = { ...c, charts: {} };
  }

  const fetched = await runPool(tasks, FEED_CONCURRENCY, async (task) => {
    // Gentle pacing to stay well clear of any rate limiting
    await new Promise((r) => setTimeout(r, FEED_PACING_MS[0] + Math.random() * (FEED_PACING_MS[1] - FEED_PACING_MS[0])));
    if (task.spec.amt) {
      const rows = await fetchAmt(task.country, task.spec.amt, task.spec.limit);
      return { ...task, rows };
    }
    const rows = await fetchRss(task.country, task.spec);
    return { ...task, rows };
  });

  // Assemble charts; AMT results are held aside for the paid:all merge
  const rssSeed = new Map();
  const rssPaidAll = {};
  const amtPaid = {};
  let totalEntries = 0;
  let okFeeds = 0;
  let amtOkCountries = 0;

  const seedRow = (row, country) => {
    if (!row || !row.id) return;
    if (!rssSeed.has(row.id)) {
      rssSeed.set(row.id, {
        country,
        name: row.name,
        developer: row.developer,
        icon: row.icon,
        genreId: row.genreId,
        storeUrl: row.storeUrl,
        priceUsd: row.priceUsd,
        priceLabel: row.priceLabel,
      });
    }
  };

  for (const item of fetched) {
    const cc = item.country;
    if (item.spec.amt) {
      if (Array.isArray(item.rows) && item.rows.length >= 200) {
        amtPaid[cc] = item.rows;
        amtOkCountries += 1;
        for (const row of item.rows) seedRow(row, cc);
      } else if (Array.isArray(item.rows) && item.rows.length > 0) {
        // Short AMT responses are still useful merge candidates
        amtPaid[cc] = item.rows;
        for (const row of item.rows) seedRow(row, cc);
      }
      continue;
    }
    if (item.spec.key === 'paid:all') {
      rssPaidAll[cc] = item.rows;
    }
    const stored =
      item.spec.genre && item.spec.key.startsWith('paid:')
        ? item.rows.slice(0, GENRE_CHART_ROWS)
        : item.rows;
    markets[cc].charts[item.spec.key] = stored;
    if (item.rows.length > 0) okFeeds += 1;
    totalEntries += stored.length;
    for (const row of stored) seedRow(row, cc);
  }

  console.log(`RSS feeds OK: ${okFeeds}/${rssTaskCount} · AMT deep feeds usable: ${amtOkCountries}/${COUNTRIES.length} · stored chart rows: ${totalEntries} · unique apps: ${rssSeed.size}`);

  // Merge each country's paid:all up to Top 500
  const paidAllStats = { targetDepth: PAID_ALL_DEPTH, amtCountries: amtOkCountries, markets: {} };
  for (const c of COUNTRIES) {
    const genreCharts = new Map();
    for (const g of CATEGORY_GENRES) {
      const rows = markets[c.code].charts[`paid:${g.id}`];
      if (Array.isArray(rows) && rows.length > 0) genreCharts.set(g.id, rows);
    }
    const { rows, stats } = mergePaidAllChart(
      rssPaidAll[c.code] || [],
      amtPaid[c.code] || null,
      genreCharts,
      PAID_ALL_DEPTH,
    );
    markets[c.code].charts['paid:all'] = rows;
    paidAllStats.markets[c.code] = stats;
    totalEntries += rows.length - (rssPaidAll[c.code] || []).length;
  }
  const depths = Object.values(paidAllStats.markets).map((s) => s.total);
  paidAllStats.summary = {
    countries: depths.length,
    minRows: Math.min(...depths),
    maxRows: Math.max(...depths),
    avgRows: Math.round(depths.reduce((a, b) => a + b, 0) / Math.max(1, depths.length)),
    gte500: depths.filter((n) => n >= 500).length,
    gte200: depths.filter((n) => n >= 200).length,
    gte100: depths.filter((n) => n >= 100).length,
  };
  console.log(
    `paid:all depth — avg ${paidAllStats.summary.avgRows} · min ${paidAllStats.summary.minRows} · max ${paidAllStats.summary.maxRows} · ≥500: ${paidAllStats.summary.gte500} countries · ≥200: ${paidAllStats.summary.gte200} · ≥100: ${paidAllStats.summary.gte100}`,
  );

  // Step 2: Enrich unique apps via batched US Lookup (all apps by default; env ENRICH_BUDGET overrides)
  const allIds = [...rssSeed.keys()].filter((id) => /^\d+$/.test(id));
  let enrichIds = allIds;
  if (allIds.length > ENRICH_BUDGET) {
    const paidTopIds = new Set();
    for (const market of Object.values(markets)) {
      for (const row of (market.charts['paid:all'] || []).slice(0, 300)) paidTopIds.add(row.id);
    }
    const countrySets = new Map();
    for (const [cc, market] of Object.entries(markets)) {
      for (const rows of Object.values(market.charts)) {
        for (const row of rows) {
          let s = countrySets.get(row.id);
          if (!s) { s = new Set(); countrySets.set(row.id, s); }
          s.add(cc);
        }
      }
    }
    const enrichSet = new Set(paidTopIds);
    for (const [id, s] of countrySets) {
      if (s.size >= 2) enrichSet.add(id);
    }
    enrichIds = allIds.filter((id) => enrichSet.has(id)).slice(0, ENRICH_BUDGET);
  }

  // Optional 7-day incremental cache: skip live lookup for already-rated apps when --cache is set
  const cachedById = new Map();
  let liveLookupIds = enrichIds;
  if (useCache && cacheSource?.apps) {
    liveLookupIds = [];
    for (const id of enrichIds) {
      const ca = cacheSource.apps[id];
      if (ca && ca.hasLookup && Number(ca.ratingCount) > 0) {
        cachedById.set(id, ca);
      } else {
        liveLookupIds.push(id);
      }
    }
    console.log(`Incremental cache (--cache): reusing ${cachedById.size} rated apps from ${cacheSource.fetchedDate} (fetching ${liveLookupIds.length} live)...`);
  }

  console.log(`Enriching ${liveLookupIds.length}/${allIds.length} unique apps via iTunes Lookup (US primary, budget=${Number.isFinite(ENRICH_BUDGET) ? ENRICH_BUDGET : 'Infinity'})...`);
  const lookupData = await fetchLookupBatch(liveLookupIds, 'us');

  // Step 3: Per-storefront fallback lookup for apps missing from US catalog OR returning 0 US reviews
  // that also rank in at least one non-US storefront. Always keep the richer rating record.
  const fallbackByCountry = new Map();
  for (const id of liveLookupIds) {
    const usItem = lookupData.get(id);
    const usRatingCount = Number(usItem?.userRatingCount ?? 0);
    if (usItem && usRatingCount > 0) continue;
    const home = getBestNonUsStorefront(id, markets, rssSeed.get(id)?.country);
    if (!home || home === 'us') continue;
    const bucket = fallbackByCountry.get(home) || [];
    bucket.push(id);
    fallbackByCountry.set(home, bucket);
  }

  let regionalRecovered = 0;
  await runPool([...fallbackByCountry.entries()], 6, async ([cc, ids]) => {
    const resMap = await fetchLookupBatch(ids, cc);
    for (const [id, val] of resMap.entries()) {
      const existing = lookupData.get(id);
      const regCount = Number(val?.userRatingCount ?? 0);
      if (!existing) {
        lookupData.set(id, val);
        regionalRecovered += 1;
      } else if (regCount > Number(existing.userRatingCount ?? 0)) {
        // Keep US pricing/storeUrl/name metadata while taking the richer regional rating record
        lookupData.set(id, {
          ...existing,
          averageUserRating: val.averageUserRating,
          userRatingCount: val.userRatingCount,
          description: existing.description || val.description || '',
          ratingStorefront: cc,
        });
        regionalRecovered += 1;
      }
    }
  });

  // Step 4: Build clean normalized apps dictionary + compute daily deltas if previous snapshot exists
  const apps = {};
  const hasBaseline = Boolean(prev && prev.markets && prev.apps);
  let valid = 0;
  let trueZero = 0;
  let missing = 0;
  let cacheReused = 0;

  for (const [id, seed] of rssSeed.entries()) {
    const lk = lookupData.get(id);
    const prevApp = prev?.apps?.[id];
    const cacheApp = cachedById.get(id) || (cacheSource?.apps?.[id] ?? null);

    // Reuse cached/prevApp metadata if --cache skipped live lookup OR if live lookup failed transiently
    const reuseFallback =
      !lk &&
      cacheApp &&
      cacheApp.hasLookup &&
      Number(cacheApp.ratingCount) > 0;

    if (reuseFallback) {
      const ratingCount = Number(cacheApp.ratingCount || 0);
      const ratingDelta =
        prevApp && hasBaseline && ratingCount > 0 && prevApp.ratingCount > 0
          ? ratingCount - prevApp.ratingCount
          : cacheApp.ratingDelta ?? null;
      apps[id] = {
        ...cacheApp,
        id,
        ratingDelta,
        hasLookup: true,
      };
      cacheReused += 1;
      valid += 1;
      continue;
    }

    const ratingCount = Number(lk?.userRatingCount ?? 0);
    const ratingDelta =
      prevApp && hasBaseline && ratingCount > 0 && prevApp.ratingCount > 0
        ? ratingCount - prevApp.ratingCount
        : null;
    const hasLookup = Boolean(lk);
    if (!hasLookup) missing += 1;
    else if (ratingCount > 0) valid += 1;
    else trueZero += 1;

    const lkPriceUsd =
      typeof lk?.price === 'number'
        ? (lk.currency && String(lk.currency).toUpperCase() !== 'USD'
            ? (seed.priceUsd > 0 ? seed.priceUsd : toUsd(lk.price, lk.currency))
            : lk.price)
        : seed.priceUsd;
    const lkFormattedPrice =
      lk?.currency && String(lk.currency).toUpperCase() !== 'USD'
        ? (seed.priceLabel || String(lk.formattedPrice || ''))
        : String(lk?.formattedPrice || seed.priceLabel || '');

    apps[id] = {
      id,
      name: String(lk?.trackName || seed.name).trim(),
      developer: String(lk?.artistName || lk?.sellerName || seed.developer).trim(),
      icon: upgradeIcon(lk?.artworkUrl512 || lk?.artworkUrl100 || seed.icon),
      screenshots: [],
      genreId: String(lk?.primaryGenreId || seed.genreId || ''),
      genreName: String(lk?.primaryGenreName || ''),
      rating: typeof lk?.averageUserRating === 'number' ? Number(lk.averageUserRating.toFixed(1)) : null,
      ratingCount,
      ratingDelta,
      sizeMb: lk?.fileSizeBytes ? Number((Number(lk.fileSizeBytes) / 1048576).toFixed(1)) : null,
      version: String(lk?.version || ''),
      releaseDate: String(lk?.releaseDate || '').slice(0, 10),
      updatedDate: String(lk?.currentVersionReleaseDate || '').slice(0, 10),
      usPrice: lkPriceUsd,
      usFormattedPrice: lkFormattedPrice,
      storeUrl: String(lk?.trackViewUrl || seed.storeUrl || `https://apps.apple.com/app/id${id}`),
      description: '',
      hasLookup,
    };
  }
  const enrichmentStats = {
    totalUnique: rssSeed.size,
    attempted: enrichIds.length,
    valid,
    trueZero,
    missing,
    regionalRecovered,
    cacheReused,
  };
  console.log(
    `Lookup enriched: valid=${valid}, trueZero=${trueZero}, missing=${missing}, regionalRecovered=${regionalRecovered}, cacheReused=${cacheReused}`,
  );

  // Backfill merged paid:all tail rows that lack an RSS price (AMT-sourced)
  let priceBackfilled = 0;
  for (const market of Object.values(markets)) {
    for (const row of market.charts['paid:all'] || []) {
      if (row.priceUsd > 0) continue;
      const app = apps[row.id];
      if (app && app.usPrice > 0) {
        row.priceLabel = app.usFormattedPrice || row.priceLabel;
        row.priceUsd = app.usPrice;
        row.currency = 'USD';
        priceBackfilled += 1;
      }
    }
  }
  if (priceBackfilled > 0) console.log(`Backfilled USD prices on ${priceBackfilled} merged tail rows from Lookup`);

  // Abort before overwriting good data if upstream RSS suffered a major outage
  if (okFeeds < Math.floor(rssTaskCount * 0.8)) {
    throw new Error(`Aborting snapshot write: only ${okFeeds}/${rssTaskCount} RSS feeds succeeded (< 80%).`);
  }

  // Inject real rankDelta on every chart row (comparing against previous day snapshot)
  const compactMarkets = {};
  let newEntries = 0;
  let rankMovers = 0;
  const paidPrices = [];
  const topRisers = [];

  for (const [cc, market] of Object.entries(markets)) {
    const compactCharts = {};
    for (const [chartKey, rows] of Object.entries(market.charts)) {
      const prevRows = prev?.markets?.[cc]?.charts?.[chartKey];
      const prevRankById = new Map();
      if (Array.isArray(prevRows)) {
        for (const pr of prevRows) prevRankById.set(String(pr.id), Number(pr.r ?? pr.rank));
      }
      compactCharts[chartKey] = rows.map((row) => {
        if (chartKey === 'paid:all' && row.priceUsd > 0) paidPrices.push(row.priceUsd);
        const prevRank = prevRankById.get(row.id);
        let d = null;
        if (hasBaseline && Array.isArray(prevRows) && prevRows.length > 0) {
          if (!prevRank) {
            d = 'new';
            newEntries += 1;
          } else {
            d = prevRank - row.rank;
            if (d !== 0) rankMovers += 1;
            if (d >= 2 && apps[row.id]) {
              topRisers.push({
                id: row.id,
                name: apps[row.id].name,
                countryCode: cc.toUpperCase(),
                chartKey,
                rank: row.rank,
                delta: d,
                priceLabel: row.priceLabel,
              });
            }
          }
        }
        return {
          r: row.rank,
          id: row.id,
          p: row.priceLabel,
          usd: row.priceUsd,
          cur: row.currency,
          d,
        };
      });
    }
    compactMarkets[cc] = {
      code: cc.toUpperCase(),
      iso: market.iso,
      region: market.region,
      zh: market.zh,
      en: market.en,
      lat: market.lat,
      lon: market.lon,
      cur: market.cur,
      charts: compactCharts,
    };
  }

  topRisers.sort((a, b) => b.delta - a.delta || a.rank - b.rank);
  const avgPaidUsd = paidPrices.length
    ? Number((paidPrices.reduce((a, b) => a + b, 0) / paidPrices.length).toFixed(2))
    : 0;

  // Rotate previous snapshot only on a new day so intraday reruns keep daily diff meaningful
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (isFreshDay && fs.existsSync(OUT_CHARTS)) {
    fs.copyFileSync(OUT_CHARTS, PREV_CHARTS);
  }

  const payload = {
    schemaVersion: 2,
    fetchedAt,
    fetchedDate,
    previousDate: hasBaseline ? prev.fetchedDate : null,
    source: 'Apple App Store Public RSS (per-country Top-500 merge: RSS head + category-union tail + Apple Marketing Tools feed) & iTunes Lookup API',
    fxDate: 'static-approx-2026-12',
    countryCount: COUNTRIES.length,
    uniqueAppCount: Object.keys(apps).length,
    feedsOk: okFeeds,
    feedsTotal: rssTaskCount,
    categoryFeeds: COUNTRIES.length * CATEGORY_GENRES.length,
    paidAllStats,
    enrichmentStats,
    markets: compactMarkets,
    apps,
  };

  let out = JSON.stringify(payload);
  if (out.length > MAX_JSON_BYTES) {
    // Size guard: trim per-country category charts to 50 rows and paid:all to 300
    console.warn(`Snapshot exceeds ${MAX_JSON_BYTES / 1048576}MB — trimming category charts to 50 rows, paid:all to 300 rows`);
    for (const compact of Object.values(payload.markets)) {
      for (const key of Object.keys(compact.charts)) {
        if (key.startsWith('paid:') && key !== 'paid:all') compact.charts[key] = compact.charts[key].slice(0, 50);
      }
      if (compact.charts['paid:all']) compact.charts['paid:all'] = compact.charts['paid:all'].slice(0, 300);
    }
    out = JSON.stringify(payload);
  }
  fs.writeFileSync(OUT_CHARTS, out);

  // Append/update rolling 30-day sync history log
  const durationMs = Date.now() - t0;
  const existingHistory = readJsonSafe(OUT_HISTORY);
  const historyList = Array.isArray(existingHistory) ? existingHistory : [];
  const entry = {
    date: fetchedDate,
    fetchedAt,
    durationMs,
    countryCount: COUNTRIES.length,
    feedsOk: okFeeds,
    feedsTotal: rssTaskCount,
    categoryFeeds: COUNTRIES.length * CATEGORY_GENRES.length,
    totalRows: totalEntries,
    uniqueApps: Object.keys(apps).length,
    newEntries: hasBaseline ? newEntries : 0,
    rankMovers: hasBaseline ? rankMovers : 0,
    hasBaseline,
    avgPaidUsd,
    paidAllAvgRows: paidAllStats.summary.avgRows,
    paidAllGte500: paidAllStats.summary.gte500,
    paidAllGte200: paidAllStats.summary.gte200,
    amtCountries: amtOkCountries,
    enrichmentStats,
    topRisers: topRisers.slice(0, 6),
  };
  const updatedHistory = [
    entry,
    ...historyList.filter((item) => item && item.date !== fetchedDate),
  ].slice(0, 30);
  fs.writeFileSync(OUT_HISTORY, JSON.stringify(updatedHistory, null, 2));

  const bytes = fs.statSync(OUT_CHARTS).size;
  console.log(
    `Done in ${(durationMs / 1000).toFixed(1)}s → ${OUT_CHARTS} (${(bytes / 1024).toFixed(1)} KB raw) · history ${updatedHistory.length}d · avgPaid $${avgPaidUsd}`,
  );
}

main().catch((err) => {
  console.error('Global chart sync failed:', err);
  process.exit(1);
});
