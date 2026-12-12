import assert from 'node:assert/strict';
import test from 'node:test';
import { FULL_CATALOG } from '../data/catalogLoader';
import { synthesizeDetailedTeardown } from './teardownSynthesizer';
import {
  buildStaticRouteSeo,
  buildTeardownSeo,
  clampMetaDescription,
  clampMetaTitle,
  injectSeoIntoHtml,
  serializeJsonLd,
} from './seo';

test('clampMetaTitle and clampMetaDescription respect optimal SEO snippet bounds', () => {
  const longTitle =
    'A Very Long Mobile Application Reverse-Engineering Teardown Report That Exceeds Optimal Search Engine Title Width';
  const clampedTitle = clampMetaTitle(longTitle, 60);
  assert.ok(clampedTitle.length <= 60);
  assert.ok(clampedTitle.endsWith('…'));

  const longDesc =
    'Discover how profitable paid iOS and Android apps sustain upfront pricing across six high-ARPU storefronts while keeping server infrastructure costs at zero dollars per month for solo indie builders.';
  const clampedDesc = clampMetaDescription(longDesc, 158);
  assert.ok(clampedDesc.length <= 158);
  assert.ok(clampedDesc.length >= 120);
});

test('buildStaticRouteSeo builds valid indexable metadata for public routes and noindex for /admin', () => {
  const home = buildStaticRouteSeo('/', 'https://paidapphunt.icu');
  assert.ok(home.title.length >= 30 && home.title.length <= 60);
  assert.ok(home.description.length >= 120 && home.description.length <= 160);
  assert.equal(home.canonicalUrl, 'https://paidapphunt.icu/');
  assert.equal(home.robots, 'index, follow');
  assert.equal(home.ogImage, 'https://paidapphunt.icu/og-image.png');

  const teardowns = buildStaticRouteSeo('/teardowns', 'https://paidapphunt.icu');
  assert.equal(teardowns.canonicalUrl, 'https://paidapphunt.icu/teardowns');
  assert.equal(teardowns.robots, 'index, follow');

  const admin = buildStaticRouteSeo('/admin', 'https://paidapphunt.icu');
  assert.equal(admin.robots, 'noindex, nofollow');
});

test('buildTeardownSeo generates Article + SoftwareApplication + BreadcrumbList JSON-LD for Android apps', () => {
  const aosApp = FULL_CATALOG.apps.find((a) => a.platform === 'android');
  assert.ok(aosApp);
  const rankings = FULL_CATALOG.rankings.filter((r) => r.appId === aosApp.id);
  const td = synthesizeDetailedTeardown(aosApp, rankings);

  const seo = buildTeardownSeo(aosApp, td, 4.99, 'https://paidapphunt.icu');
  assert.equal(seo.ogType, 'article');
  assert.equal(seo.canonicalUrl, `https://paidapphunt.icu/teardown/${td.slug}`);
  assert.ok(seo.title.length <= 60);
  assert.ok(seo.description.length <= 158);

  const graph = (seo.jsonLd as { '@graph': Array<{ '@type': string }> })['@graph'];
  assert.deepEqual(
    graph.map((n) => n['@type']),
    ['Article', 'SoftwareApplication', 'BreadcrumbList'],
  );
});

test('injectSeoIntoHtml escapes closing script tags and rewrites SEO markers cleanly', () => {
  const template = `<!doctype html><html><head><!-- SEO_HEAD_START --><title>Old</title><!-- SEO_HEAD_END --></head><body><div id="root"></div></body></html>`;
  const meta = buildStaticRouteSeo('/', 'https://paidapphunt.icu');
  meta.title = 'Safe <Title> "Quoted" & More';
  meta.jsonLd = { '@type': 'WebSite', name: '</script><script>alert(1)</script>' };

  const out = injectSeoIntoHtml(template, meta, '<main>Preview</main>');
  assert.ok(out.includes('<title>Safe &lt;Title&gt; &quot;Quoted&quot; &amp; More</title>'));
  assert.ok(!out.includes('</script><script>alert(1)'));
  // Body copy is injected as a visible article after #root (not noscript-wrapped)
  // so crawlers and AI agents read it in the initial HTML.
  assert.ok(out.includes('<div id="root"></div>\n    <main>Preview</main>'));
  assert.ok(!out.includes('<noscript>'));
  assert.ok(!serializeJsonLd(meta.jsonLd).includes('</script>'));
});
