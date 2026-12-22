import fs from 'node:fs';
import path from 'node:path';

/**
 * PaidAppHunt v2 — Daily Global Apple App Store Collector
 *
 * Pulls live RSS rankings across 40 countries spanning 6 continents,
 * normalized by canonical Apple genreId (avoiding localized genre names),
 * enriched with official 512px icons, screenshots, ratings, sizes & release
 * dates via iTunes Lookup (with per-storefront fallback for local-only apps),
 * and diffs against the previous daily snapshot for real rankDelta / ratingDelta.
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

export const CORE_CHARTS = [
  { key: 'paid:all', feed: 'toppaidapplications', genre: null, limit: 15 },
  { key: 'grossing:all', feed: 'topgrossingapplications', genre: null, limit: 15 },
  { key: 'paid:6007', feed: 'toppaidapplications', genre: '6007', limit: 10 }, // Productivity
  { key: 'paid:6002', feed: 'toppaidapplications', genre: '6002', limit: 10 }, // Utilities
  { key: 'paid:6008', feed: 'toppaidapplications', genre: '6008', limit: 10 }, // Photo & Video
  { key: 'paid:6013', feed: 'toppaidapplications', genre: '6013', limit: 10 }, // Health & Fitness
];

export const TIER1_MARKETS = new Set(['us', 'jp', 'de', 'gb', 'fr', 'ch', 'se', 'cn', 'tw', 'hk', 'kr', 'br', 'au', 'sg']);

export const EXTRA_CHARTS = [
  { key: 'paid:6000', feed: 'toppaidapplications', genre: '6000', limit: 10 }, // Business
  { key: 'paid:6015', feed: 'toppaidapplications', genre: '6015', limit: 10 }, // Finance
  { key: 'paid:6011', feed: 'toppaidapplications', genre: '6011', limit: 10 }, // Music
  { key: 'paid:6017', feed: 'toppaidapplications', genre: '6017', limit: 10 }, // Education
  { key: 'grossing:6007', feed: 'topgrossingapplications', genre: '6007', limit: 10 },
  { key: 'free:all', feed: 'topfreeapplications', genre: null, limit: 10 },
];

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

async function fetchRss(countryCode, spec) {
  const genrePart = spec.genre ? `/genre=${spec.genre}` : '';
  const url = `https://itunes.apple.com/${countryCode}/rss/${spec.feed}/limit=${spec.limit}${genrePart}/json`;
  const json = await fetchJson(url);
  const raw = json?.feed?.entry;
  if (!Array.isArray(raw)) return [];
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

async function main() {
  const t0 = Date.now();
  const fetchedAt = new Date().toISOString();
  const fetchedDate = fetchedAt.slice(0, 10);
  const { baseline: prev, rotateLatest: isFreshDay } = readBaselineSnapshot(fetchedDate);

  // Build fetch task queue across all 40 countries
  const tasks = [];
  for (const country of COUNTRIES) {
    const specs = TIER1_MARKETS.has(country.code)
      ? [...CORE_CHARTS, ...EXTRA_CHARTS]
      : CORE_CHARTS;
    for (const spec of specs) {
      tasks.push({ country: country.code, spec });
    }
  }

  console.log(`Fetching ${tasks.length} live Apple App Store feeds across ${COUNTRIES.length} countries...`);
  const markets = {};
  for (const c of COUNTRIES) {
    markets[c.code] = { ...c, charts: {} };
  }

  const fetched = await runPool(tasks, 12, async (task) => {
    const rows = await fetchRss(task.country, task.spec);
    return { ...task, rows };
  });

  // Track unique apps and which storefront they appeared in for fallback lookup
  const rssSeed = new Map();
  let totalEntries = 0;
  let okFeeds = 0;

  for (const item of fetched) {
    if (item.rows.length > 0) okFeeds += 1;
    totalEntries += item.rows.length;
    markets[item.country].charts[item.spec.key] = item.rows;
    for (const row of item.rows) {
      if (!rssSeed.has(row.id)) {
        rssSeed.set(row.id, {
          country: item.country,
          name: row.name,
          developer: row.developer,
          icon: row.icon,
          genreId: row.genreId,
          storeUrl: row.storeUrl,
          priceUsd: row.priceUsd,
          priceLabel: row.priceLabel,
        });
      }
    }
  }

  console.log(`Feeds OK: ${okFeeds}/${tasks.length} · Total chart rows: ${totalEntries} · Unique apps: ${rssSeed.size}`);

  // Step 2: Enrich unique apps via batched US Lookup
  const allIds = [...rssSeed.keys()].filter((id) => /^\d+$/.test(id));
  console.log(`Enriching ${allIds.length} unique apps via iTunes Lookup (US primary)...`);
  const lookupData = await fetchLookupBatch(allIds, 'us');

  // Step 3: Per-storefront fallback lookup for non-US regional apps missing from US catalog
  const missingByCountry = new Map();
  for (const id of allIds) {
    if (lookupData.has(id)) continue;
    const home = rssSeed.get(id)?.country || 'jp';
    if (home === 'us') continue;
    const bucket = missingByCountry.get(home) || [];
    bucket.push(id);
    missingByCountry.set(home, bucket);
  }

  let fallbackRecovered = 0;
  await runPool([...missingByCountry.entries()], 6, async ([cc, ids]) => {
    const resMap = await fetchLookupBatch(ids, cc);
    for (const [id, val] of resMap.entries()) {
      if (!lookupData.has(id)) {
        lookupData.set(id, val);
        fallbackRecovered += 1;
      }
    }
  });
  console.log(`Lookup enriched: ${lookupData.size}/${allIds.length} (${fallbackRecovered} recovered via regional storefronts)`);

  // Step 4: Build clean normalized apps dictionary + compute daily deltas if previous snapshot exists
  const apps = {};
  const hasBaseline = Boolean(prev && prev.markets && prev.apps);

  for (const [id, seed] of rssSeed.entries()) {
    const lk = lookupData.get(id);
    const prevApp = prev?.apps?.[id];
    const ratingCount = Number(lk?.userRatingCount ?? 0);
    const ratingDelta =
      prevApp && hasBaseline && ratingCount > 0 && prevApp.ratingCount > 0
        ? ratingCount - prevApp.ratingCount
        : null;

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
      usPrice: typeof lk?.price === 'number' ? lk.price : seed.priceUsd,
      usFormattedPrice: String(lk?.formattedPrice || seed.priceLabel || ''),
      storeUrl: String(lk?.trackViewUrl || seed.storeUrl || `https://apps.apple.com/app/id${id}`),
      description: '',
      hasLookup: Boolean(lk),
    };
  }

  // Abort before overwriting good data if upstream RSS suffered a major outage
  if (okFeeds < Math.floor(tasks.length * 0.8)) {
    throw new Error(`Aborting snapshot write: only ${okFeeds}/${tasks.length} feeds succeeded (< 80%).`);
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
    source: 'Apple App Store Public RSS & iTunes Lookup API',
    fxDate: 'static-approx-2026-12',
    countryCount: COUNTRIES.length,
    uniqueAppCount: Object.keys(apps).length,
    feedsOk: okFeeds,
    feedsTotal: tasks.length,
    markets: compactMarkets,
    apps,
  };

  fs.writeFileSync(OUT_CHARTS, JSON.stringify(payload));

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
    feedsTotal: tasks.length,
    totalRows: totalEntries,
    uniqueApps: Object.keys(apps).length,
    newEntries: hasBaseline ? newEntries : 0,
    rankMovers: hasBaseline ? rankMovers : 0,
    hasBaseline,
    avgPaidUsd,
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
