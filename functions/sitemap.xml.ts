import { SEED_TEARDOWNS } from '../src/data/seedCatalog';
import { isPublishedTeardown } from '../src/lib/radar';

export async function onRequest(): Promise<Response> {
  const baseUrl = 'https://paidapphunt.icu';
  const urls = [
    `${baseUrl}/`,
    `${baseUrl}/teardowns`,
    `${baseUrl}/arsenal`,
    `${baseUrl}/digest`,
    ...SEED_TEARDOWNS.filter(isPublishedTeardown).map(
      (t) => `${baseUrl}/teardown/${t.slug}`,
    ),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u}</loc>
    <changefreq>daily</changefreq>
  </url>`,
  )
  .join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
