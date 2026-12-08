import { FULL_CATALOG } from '../src/data/catalogLoader';

export async function onRequest(): Promise<Response> {
  const baseUrl = 'https://paidapphunt.icu';
  const urls = [
    `${baseUrl}/`,
    `${baseUrl}/teardowns`,
    `${baseUrl}/arsenal`,
    `${baseUrl}/digest`,
    ...FULL_CATALOG.apps
      .filter((a) => a.teardownSlug)
      .map((a) => `${baseUrl}/teardown/${a.teardownSlug}`),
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
