// scripts/generate-sitemap.mjs
import fs from 'node:fs';
import path from 'node:path';

const SITE_URL = (process.env.VITE_SITE_URL || 'https://paidapphunt.icu').replace(/\/$/, '');
const today = new Date().toISOString().split('T')[0];

const DATA_FILE = path.resolve('src/data/catalog1000.json');
const ROUTE_PREFIX = '/teardown/';

const staticPaths = [
  '/',
  '/submit',
  '/insights',
  '/teardowns',
  '/cases',
  '/arsenal',
  '/digest',
  '/market/us',
  '/market/jp',
  '/market/gb',
  '/market/de',
  '/market/hk',
  '/market/tw',
];

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugifyAppName(name, storeId, platform = 'ios') {
  const cleanName = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const tag = platform === 'android' ? 'aos' : 'ios';
  const cleanId =
    platform === 'android'
      ? String(storeId || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48)
      : String(storeId || '').replace(/[^0-9]/g, '');
  return `${cleanName || `${tag}-app`}-${tag}-${cleanId || 'teardown'}`;
}

let appPaths = [];
if (fs.existsSync(DATA_FILE)) {
  const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  const items = Array.isArray(raw) ? raw : raw.apps || [];
  appPaths = items
    .map((item) => {
      const slug =
        item.teardownSlug ||
        item.slug ||
        slugifyAppName(item.name, item.storeId || item.id, item.platform);
      return slug ? `${ROUTE_PREFIX}${encodeURIComponent(slug)}` : null;
    })
    .filter(Boolean);
}

const uniqueUrls = [...new Set([...staticPaths, ...appPaths])];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls
  .map(
    (route) => `  <url>
    <loc>${escapeXml(`${SITE_URL}${route}`)}</loc>
    <lastmod>${today}</lastmod>
    <priority>${route === '/' ? '1.0' : route === '/submit' ? '0.7' : '0.8'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

const publicDir = path.resolve('public');
fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), xml, 'utf8');

const distDir = path.resolve('dist');
if (fs.existsSync(distDir)) {
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), xml, 'utf8');
}

console.log(`Generated sitemap.xml with ${uniqueUrls.length} URLs for ${SITE_URL}`);
