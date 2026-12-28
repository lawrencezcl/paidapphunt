/**
 * PaidAppHunt — Embeddable 5-Country Pricing Card SVG (Cloudflare Pages Function).
 *
 * GET /api/card/:storeId.svg?theme=auto|dark|light
 *   - Loads `/data/global-charts.json` via `env.ASSETS.fetch(...)` with a 5-minute
 *     in-memory compact Map cache (raw 12 MB payload is eligible for GC immediately).
 *   - Renders a pure no-JS 520×220 SVG showing app name, developer, US rating,
 *     US / CN / JP / GB / DE local prices (honest `—` if absent), and paidapphunt.com footer.
 */

interface AssetsBindingLike {
  fetch(input: Request | string): Promise<Response>;
}

interface Env {
  ASSETS?: AssetsBindingLike;
}

interface ChartRow {
  id?: string;
  p?: string;
  r?: number;
  usd?: number;
  cur?: string;
}

interface RawApp {
  id?: string;
  name?: string;
  developer?: string;
  genreName?: string;
  rating?: number;
  ratingCount?: number;
  usPrice?: number;
  usFormattedPrice?: string;
  storeUrl?: string;
}

interface RawMarket {
  cur?: string;
  charts?: Record<string, ChartRow[] | undefined>;
}

interface RawSnapshot {
  fetchedDate?: string;
  apps?: Record<string, RawApp>;
  markets?: Record<string, RawMarket>;
}

interface CardEntry {
  id: string;
  name: string;
  developer: string;
  genreName: string;
  rating: number | null;
  ratingCount: number;
  ratingRegion: string;
  prices: Record<(typeof MARKETS)[number], string>;
}

interface SnapshotCache {
  fetchedDate: string;
  expiresAt: number;
  cards: Map<string, CardEntry>;
}

type CardTheme = 'auto' | 'dark' | 'light';

const STORE_ID_RE = /^\d{4,15}$/;
const MARKETS = ['us', 'cn', 'jp', 'gb', 'de'] as const;
const MARKET_LABELS: Record<(typeof MARKETS)[number], string> = {
  us: 'US',
  cn: 'CN',
  jp: 'JP',
  gb: 'GB',
  de: 'DE',
};
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedSnapshot: SnapshotCache | null = null;
let loadingPromise: Promise<SnapshotCache> | null = null;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizePrice(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (/^(free|get|hämta|获取|免費|無料|入手|laden|gratis)$/i.test(cleaned)) return '';
  return cleaned.replace(/^(\$|¥|￥|£|€)\s+/, '$1');
}

function extractStorefrontCode(storeUrl?: string): string {
  if (!storeUrl) return 'US';
  const m = /apps\.apple\.com\/([a-z]{2})\/app\//i.exec(storeUrl);
  return m ? m[1].toUpperCase() : 'US';
}

function displayWidth(str: string): number {
  let w = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2e80 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe10 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x20000 && cp <= 0x3fffd)
    ) {
      w += 1.9;
    } else {
      w += 1;
    }
  }
  return w;
}

function truncateText(raw: string, maxUnits: number): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (displayWidth(clean) <= maxUnits) return clean;
  let out = '';
  let used = 0;
  for (const ch of clean) {
    const step = displayWidth(ch);
    if (used + step > maxUnits - 1.2) break;
    out += ch;
    used += step;
  }
  return `${out.trim()}…`;
}

function formatRatingCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(count));
}

function buildCompactCache(raw: RawSnapshot): SnapshotCache {
  const cards = new Map<string, CardEntry>();
  const apps = raw.apps && typeof raw.apps === 'object' ? raw.apps : {};

  const getOrCreate = (id: string): CardEntry => {
    let entry = cards.get(id);
    if (entry) return entry;
    const app = apps[id];
    const sf = extractStorefrontCode(app?.storeUrl);
    const hasUsFallback =
      sf === 'US' &&
      (normalizePrice(app?.usFormattedPrice) !== '' ||
        (typeof app?.usPrice === 'number' && app.usPrice > 0));
    const fallbackUsPrice = hasUsFallback
      ? normalizePrice(app?.usFormattedPrice) || `$${Number(app!.usPrice).toFixed(2)}`
      : '—';

    entry = {
      id,
      name: (app?.name || `App #${id}`).trim(),
      developer: (app?.developer || 'Unknown developer').trim(),
      genreName: (app?.genreName || '').trim(),
      rating: typeof app?.rating === 'number' && app.rating > 0 ? app.rating : null,
      ratingCount: typeof app?.ratingCount === 'number' && app.ratingCount > 0 ? app.ratingCount : 0,
      ratingRegion: sf,
      prices: {
        us: fallbackUsPrice,
        cn: '—',
        jp: '—',
        gb: '—',
        de: '—',
      },
    };
    cards.set(id, entry);
    return entry;
  };

  for (const id of Object.keys(apps)) {
    if (STORE_ID_RE.test(id)) getOrCreate(id);
  }

  const markets = raw.markets && typeof raw.markets === 'object' ? raw.markets : {};
  for (const cc of MARKETS) {
    const charts = markets[cc]?.charts;
    if (!charts || typeof charts !== 'object') continue;

    // Prefer overall paid chart first, then category paid charts (never free/grossing).
    const chartKeys = Object.keys(charts)
      .filter((k) => k.startsWith('paid:'))
      .sort((a, b) => (a === 'paid:all' ? -1 : b === 'paid:all' ? 1 : a.localeCompare(b)));

    for (const chartKey of chartKeys) {
      const rows = charts[chartKey];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        const id = typeof row?.id === 'string' ? row.id : '';
        if (!STORE_ID_RE.test(id)) continue;
        const price = normalizePrice(row?.p);
        if (!price) continue;
        const entry = getOrCreate(id);
        if (entry.prices[cc] === '—' || chartKey === 'paid:all') {
          entry.prices[cc] = price;
        }
      }
    }
  }

  return {
    fetchedDate: typeof raw.fetchedDate === 'string' ? raw.fetchedDate : '',
    expiresAt: Date.now() + CACHE_TTL_MS,
    cards,
  };
}

async function loadSnapshot(request: Request, env: Env): Promise<SnapshotCache> {
  const now = Date.now();
  if (cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return cachedSnapshot;
  }
  if (loadingPromise) return loadingPromise;

  if (!env.ASSETS) {
    throw new Error('ASSETS_NOT_CONFIGURED');
  }

  loadingPromise = (async () => {
    const assetReq = new Request(new URL('/data/global-charts.json', request.url));
    const res = await env.ASSETS!.fetch(assetReq);
    if (!res.ok) {
      throw new Error(`ASSETS_FETCH_${res.status}`);
    }
    const raw = (await res.json()) as RawSnapshot;
    const compact = buildCompactCache(raw);
    cachedSnapshot = compact;
    return compact;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

function themeCss(theme: CardTheme): string {
  const light =
    '.bg{fill:#ffffff}.bd{stroke:#cbd5e1}.panel{fill:#f8fafc;stroke:#e2e8f0}.fg{fill:#0f172a}.muted{fill:#475569}.subtle{fill:#64748b}.accent{fill:#0284c7}.star{fill:#d97706}.div{stroke:#e2e8f0}.pill{fill:#e0f2fe}';
  const dark =
    '.bg{fill:#0b1220}.bd{stroke:#1e293b}.panel{fill:#111a2e;stroke:#1e293b}.fg{fill:#f8fafc}.muted{fill:#cbd5e1}.subtle{fill:#64748b}.accent{fill:#38bdf8}.star{fill:#fbbf24}.div{stroke:#1e293b}.pill{fill:#0c273b}';
  if (theme === 'dark') return dark;
  if (theme === 'light') return light;
  return `${light}@media (prefers-color-scheme:dark){${dark}}`;
}

function svgResponse(svg: string, status: number, cacheControl: string): Response {
  return new Response(svg, {
    status,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

function fallbackCardSvg(message: string, subtitle: string, theme: CardTheme): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="220" viewBox="0 0 520 220" role="img" aria-label="${escapeXml(message)}">
  <title>${escapeXml(message)}</title>
  <style>
    ${themeCss(theme)}
    .f{font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
  </style>
  <rect x="0.75" y="0.75" width="518.5" height="218.5" rx="14" class="bg bd" stroke-width="1.5"/>
  <text x="260" y="98" text-anchor="middle" class="f fg" font-size="16" font-weight="700">${escapeXml(message)}</text>
  <text x="260" y="124" text-anchor="middle" class="f muted" font-size="12.5">${escapeXml(subtitle)}</text>
  <line x1="28" y1="176" x2="492" y2="176" class="div" stroke-width="1"/>
  <text x="28" y="198" class="f accent" font-size="12" font-weight="600">paidapphunt.com</text>
  <text x="492" y="198" text-anchor="end" class="f subtle" font-size="11">Global App Store Paid Charts</text>
</svg>`;
}

function renderCardSvg(card: CardEntry, fetchedDate: string, theme: CardTheme): string {
  const safeName = escapeXml(truncateText(card.name, 34));
  const safeDev = escapeXml(truncateText(card.developer, 36));
  const ratingText =
    card.rating !== null
      ? `${card.ratingRegion} ★ ${card.rating.toFixed(1)}${card.ratingCount > 0 ? ` (${formatRatingCount(card.ratingCount)})` : ''}`
      : `${card.ratingRegion} ★ —`;
  const safeRating = escapeXml(ratingText);
  const safeGenre = card.genreName ? escapeXml(truncateText(card.genreName, 16)) : '';
  const safeDate = fetchedDate ? escapeXml(fetchedDate) : 'Latest snapshot';

  const tileWidth = 86;
  const tileGap = 8.5;
  const startX = 28;
  const tiles = MARKETS.map((cc, idx) => {
    const x = startX + idx * (tileWidth + tileGap);
    const price = card.prices[cc] || '—';
    const fontSize = price.length > 8 ? '12.5' : '14.5';
    return `<g transform="translate(${x.toFixed(1)}, 96)">
    <rect width="${tileWidth}" height="62" rx="9" class="panel" stroke-width="1"/>
    <text x="${tileWidth / 2}" y="22" text-anchor="middle" class="f subtle" font-size="11" font-weight="700" letter-spacing="0.06em">${MARKET_LABELS[cc]}</text>
    <text x="${tileWidth / 2}" y="45" text-anchor="middle" class="f fg" font-size="${fontSize}" font-weight="700">${escapeXml(price)}</text>
  </g>`;
  }).join('\n  ');

  const ariaLabel = escapeXml(
    `${card.name} by ${card.developer} — US ${card.prices.us}, CN ${card.prices.cn}, JP ${card.prices.jp}, GB ${card.prices.gb}, DE ${card.prices.de}`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="220" viewBox="0 0 520 220" role="img" aria-label="${ariaLabel}" data-store-id="${escapeXml(card.id)}">
  <title>${safeName} — PaidAppHunt</title>
  <style>
    ${themeCss(theme)}
    .f{font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
  </style>
  <rect x="0.75" y="0.75" width="518.5" height="218.5" rx="14" class="bg bd" stroke-width="1.5"/>
  <text x="28" y="42" class="f fg" font-size="20" font-weight="700" letter-spacing="-0.02em">${safeName}</text>
  <text x="28" y="66" class="f muted" font-size="13">${safeDev}${safeGenre ? ` · ${safeGenre}` : ''}</text>
  <rect x="356" y="24" width="136" height="26" rx="13" class="pill"/>
  <text x="424" y="41" text-anchor="middle" class="f star" font-size="12" font-weight="700">${safeRating}</text>
  ${tiles}
  <line x1="28" y1="176" x2="492" y2="176" class="div" stroke-width="1"/>
  <text x="28" y="198" class="f accent" font-size="12" font-weight="700">paidapphunt.com</text>
  <text x="492" y="198" text-anchor="end" class="f subtle" font-size="11">${safeDate} · App #${escapeXml(card.id)}</text>
</svg>`;
}

export async function onRequestGet(context: {
  request: Request;
  env: Env;
  params: { file?: string | string[] };
}): Promise<Response> {
  const url = new URL(context.request.url);
  const rawTheme = (url.searchParams.get('theme') || 'auto').toLowerCase();
  const theme: CardTheme = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : 'auto';

  const rawFile = Array.isArray(context.params.file)
    ? context.params.file[0] || ''
    : context.params.file || '';

  if (!rawFile.toLowerCase().endsWith('.svg')) {
    return svgResponse(
      fallbackCardSvg('Invalid card path', 'Expected /api/card/<storeId>.svg', theme),
      400,
      'no-store',
    );
  }

  const storeId = rawFile.slice(0, -4);
  if (!STORE_ID_RE.test(storeId)) {
    return svgResponse(
      fallbackCardSvg('Invalid App Store ID', 'Provide a numeric App Store track ID.', theme),
      400,
      'no-store',
    );
  }

  let snapshot: SnapshotCache;
  try {
    snapshot = await loadSnapshot(context.request, context.env);
  } catch {
    return svgResponse(
      fallbackCardSvg('Snapshot unavailable', 'Please try again shortly.', theme),
      503,
      'no-store',
    );
  }

  const card = snapshot.cards.get(storeId);
  if (!card) {
    return svgResponse(
      fallbackCardSvg(
        `App #${storeId} not charted`,
        'This app is not in the current PaidAppHunt snapshot.',
        theme,
      ),
      404,
      'public, max-age=300',
    );
  }

  return svgResponse(
    renderCardSvg(card, snapshot.fetchedDate, theme),
    200,
    'public, max-age=3600',
  );
}
