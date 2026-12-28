/**
 * PaidAppHunt — Embeddable Vector Badge Endpoint (Cloudflare Pages Function).
 *
 * GET /api/badge/:storeId.svg?type=featured|teardown&theme=auto|dark|light
 *   - Pure, zero-external-request SVG badge with automatic light/dark support.
 *   - XML-escapes all dynamic text; validates numeric App Store ID.
 */

type BadgeType = 'featured' | 'teardown';
type BadgeTheme = 'auto' | 'dark' | 'light';

const STORE_ID_RE = /^\d{4,15}$/;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function svgResponse(svg: string, status = 200, cacheControl = 'public, max-age=3600'): Response {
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

function buildThemeCss(theme: BadgeTheme, isTeardown: boolean): string {
  const lightAccent = isTeardown ? '#b45309' : '#0284c7';
  const darkAccent = isTeardown ? '#fbbf24' : '#38bdf8';
  const lightPill = isTeardown ? '#fef3c7' : '#e0f2fe';
  const darkPill = isTeardown ? '#31230a' : '#0c273b';

  const lightVars = `.bg{fill:#ffffff}.bd{stroke:#cbd5e1}.fg{fill:#0f172a}.muted{fill:#475569}.accent{fill:${lightAccent}}.accent-stroke{stroke:${lightAccent}}.pill{fill:${lightPill}}.dot{fill:${lightAccent}}`;
  const darkVars = `.bg{fill:#0b1220}.bd{stroke:#263244}.fg{fill:#f8fafc}.muted{fill:#94a3b8}.accent{fill:${darkAccent}}.accent-stroke{stroke:${darkAccent}}.pill{fill:${darkPill}}.dot{fill:${darkAccent}}`;

  if (theme === 'dark') return darkVars;
  if (theme === 'light') return lightVars;
  return `${lightVars}@media (prefers-color-scheme:dark){${darkVars}}`;
}

export async function onRequestGet(context: {
  request: Request;
  params: { file?: string | string[] };
}): Promise<Response> {
  const rawFile = Array.isArray(context.params.file)
    ? context.params.file[0] || ''
    : context.params.file || '';

  if (!rawFile.toLowerCase().endsWith('.svg')) {
    return svgResponse(
      `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="32" viewBox="0 0 180 32" role="img" aria-label="Invalid badge path"><rect width="180" height="32" rx="6" fill="#0f172a"/><text x="90" y="20" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="11" fill="#f8fafc">Invalid badge path</text></svg>`,
      400,
      'no-store',
    );
  }

  const storeId = rawFile.slice(0, -4);
  if (!STORE_ID_RE.test(storeId)) {
    return svgResponse(
      `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="32" viewBox="0 0 180 32" role="img" aria-label="Invalid App ID"><rect width="180" height="32" rx="6" fill="#0f172a"/><text x="90" y="20" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="11" fill="#f8fafc">Invalid App ID</text></svg>`,
      400,
      'no-store',
    );
  }

  const url = new URL(context.request.url);
  const rawType = (url.searchParams.get('type') || 'featured').toLowerCase();
  const type: BadgeType = rawType === 'teardown' ? 'teardown' : 'featured';

  const rawTheme = (url.searchParams.get('theme') || 'auto').toLowerCase();
  const theme: BadgeTheme = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : 'auto';

  const isTeardown = type === 'teardown';
  const label = isTeardown ? 'Deep Teardown · PaidAppHunt' : 'Featured on PaidAppHunt';
  const titleText = escapeXml(`${label} (App #${storeId})`);
  const safeLabel = escapeXml(label);
  const width = isTeardown ? 228 : 206;
  const height = 34;
  const css = buildThemeCss(theme, isTeardown);

  const glyph = isTeardown
    ? `<rect x="10" y="9" width="16" height="16" rx="4" class="pill"/><path d="M14.5 14h7M14.5 17h5M14.5 20h6" stroke-width="1.5" stroke-linecap="round" fill="none" class="accent-stroke"/><circle cx="21.5" cy="17" r="1.1" class="dot"/>`
    : `<rect x="10" y="9" width="16" height="16" rx="4" class="pill"/><circle cx="18" cy="17" r="4.5" class="accent" fill-opacity="0.22"/><path d="M18 13.8l1.05 2.13 2.35.34-1.7 1.66.4 2.34L18 19.16l-2.1 1.1.4-2.34-1.7-1.66 2.35-.34z" class="dot"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${titleText}" data-store-id="${escapeXml(storeId)}" data-badge-type="${type}">
  <title>${titleText}</title>
  <style>
    ${css}
    .txt{font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:12px;font-weight:600;letter-spacing:-0.01em}
  </style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="8" class="bg bd" stroke-width="1.2"/>
  ${glyph}
  <text x="34" y="21" class="txt fg">${safeLabel}</text>
</svg>`;

  return svgResponse(svg, 200, 'public, max-age=3600');
}
