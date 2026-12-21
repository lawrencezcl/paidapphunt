import { FULL_CATALOG } from '../src/data/catalogLoader';
import { SEED_TEARDOWNS } from '../src/data/seedCatalog';
import { SEED_CASE_STUDIES } from '../src/data/seedCaseStudies';
import { ALLOWED_COUNTRIES } from '../src/lib/radar';
import { DEFAULT_SITE_URL } from '../src/lib/seo';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function onRequest(): Promise<Response> {
  const baseUrl = DEFAULT_SITE_URL;
  const lastmod = new Date().toISOString().slice(0, 10);
  const editorialIds = new Set(SEED_TEARDOWNS.map((t) => t.appId));

  const entries: Array<{ loc: string; priority: string; changefreq: string }> = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/submit`, priority: '0.7', changefreq: 'monthly' },
    { loc: `${baseUrl}/insights`, priority: '0.95', changefreq: 'daily' },
    { loc: `${baseUrl}/teardowns`, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/cases`, priority: '0.9', changefreq: 'hourly' },
    { loc: `${baseUrl}/arsenal`, priority: '0.8', changefreq: 'weekly' },
    { loc: `${baseUrl}/digest`, priority: '0.8', changefreq: 'weekly' },
    // Market hub pages (index role in the hub-and-spoke link structure)
    ...ALLOWED_COUNTRIES.map((country) => ({
      loc: `${baseUrl}/market/${country}`,
      priority: '0.8',
      changefreq: 'daily',
    })),
    ...SEED_CASE_STUDIES.map((c) => ({
      loc: `${baseUrl}/cases/${encodeURIComponent(c.slug)}`,
      priority: '0.85',
      changefreq: 'weekly',
    })),
    ...FULL_CATALOG.apps
      .filter((a) => Boolean(a.teardownSlug))
      .map((a) => ({
        loc: `${baseUrl}/teardown/${encodeURIComponent(a.teardownSlug!)}`,
        priority: editorialIds.has(a.id) ? '0.85' : '0.7',
        changefreq: 'weekly',
      })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
