import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_WALL_MARKER,
  applyRadarPreset,
  computeArbitrageSignal,
  computeIndieBreakEven,
  estimateMonthlyRevenueRange,
  estimateReadMinutes,
  extractMarkdownHeadings,
  extractUniqueGenres,
  filterChartRows,
  formatRankDelta,
  isPublishedTeardown,
  isSafeHttpUrl,
  slugifyAppName,
  splitTeardownMarkdown,
} from './radar';
import type { ChartRow, RadarFilters } from '../types/radar';

const mockRows: ChartRow[] = [
  {
    appId: 'ios_1',
    country: 'us',
    chartType: 'top_paid',
    rank: 2,
    rankDelta: 4,
    price: 5.99,
    currency: 'USD',
    formattedPrice: '$5.99',
    snapshotDate: '2026-12-08',
    crossRegionRanks: { us: 2, gb: 3 },
    arbitrageSignal: 'Strong in US #2 / GB #3 · Open gap in JP, DE',
    app: {
      id: 'ios_1',
      platform: 'ios',
      storeId: '1164801111',
      bundleId: 'com.tantsissa.autosleep',
      name: 'AutoSleep Track Sleep',
      developer: 'Tantsissa',
      iconUrl: '',
      iconAccent: '#1d4ed8',
      screenshots: [],
      storeUrl: 'https://apps.apple.com/us/app/id1164801111',
      primaryGenre: 'Health & Fitness',
      averageRating: 4.8,
      ratingCount: 52000,
      fileSizeBytes: 28_000_000,
      releaseDate: '2016-12-10',
      currentVersionReleaseDate: '2026-11-18',
      monetizationType: 'paid_upfront',
      soloBuildDifficulty: 3,
      backendDependency: 'local_only',
      estimatedMvpWeeks: 3,
      hasTeardown: true,
      teardownSlug: 'autosleep-ios-1164801111',
    },
  },
  {
    appId: 'ios_2',
    country: 'us',
    chartType: 'top_paid',
    rank: 1,
    rankDelta: 999,
    price: 9.99,
    currency: 'USD',
    formattedPrice: '$9.99',
    snapshotDate: '2026-12-08',
    crossRegionRanks: { us: 1, jp: 5, de: 2, gb: 1, hk: 4, tw: 6 },
    arbitrageSignal: null,
    app: {
      id: 'ios_2',
      platform: 'ios',
      storeId: '904237743',
      bundleId: 'com.culturedcode.ThingsiPhone',
      name: 'Things 3',
      developer: 'Cultured Code',
      iconUrl: '',
      iconAccent: '#2563eb',
      screenshots: [],
      storeUrl: 'https://apps.apple.com/us/app/id904237743',
      primaryGenre: 'Productivity',
      averageRating: 4.9,
      ratingCount: 41000,
      fileSizeBytes: 42_000_000,
      releaseDate: '2017-05-18',
      currentVersionReleaseDate: '2026-11-29',
      monetizationType: 'paid_upfront',
      soloBuildDifficulty: 5,
      backendDependency: 'light_cloud',
      estimatedMvpWeeks: 6,
      hasTeardown: true,
      teardownSlug: 'things-3-ios-904237743',
    },
  },
];

const baseFilters: RadarFilters = {
  country: 'us',
  chartType: 'top_paid',
  localOnly: false,
  maxDifficulty: null,
  monetization: 'all',
  genre: 'all',
  onlySaved: false,
  onlyRisingOrNew: false,
  onlyWithTeardown: false,
  searchQuery: '',
  sortBy: 'rank',
};

test('splitTeardownMarkdown splits public and auth-gated sections accurately', () => {
  const sample = `## Public Section\nVisible text\n\n${AUTH_WALL_MARKER}\n\n## Gated Section\nLocked text`;
  const result = splitTeardownMarkdown(sample);
  assert.equal(result.hasGate, true);
  assert.equal(result.publicMarkdown, '## Public Section\nVisible text');
  assert.equal(result.gatedMarkdown, '## Gated Section\nLocked text');
});

test('splitTeardownMarkdown handles markdown without marker cleanly', () => {
  const result = splitTeardownMarkdown('## Only Public');
  assert.equal(result.hasGate, false);
  assert.equal(result.publicMarkdown, '## Only Public');
  assert.equal(result.gatedMarkdown, '');
});

test('filterChartRows enforces local_only and maxDifficulty filters', () => {
  const result = filterChartRows(mockRows, {
    ...baseFilters,
    localOnly: true,
    maxDifficulty: 4,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].app.id, 'ios_1');
});

test('filterChartRows supports genre and saved watchlist filters', () => {
  const byGenre = filterChartRows(mockRows, {
    ...baseFilters,
    genre: 'Productivity',
  });
  assert.equal(byGenre.length, 1);
  assert.equal(byGenre[0].app.id, 'ios_2');

  const savedSet = new Set(['ios_1']);
  const onlySaved = filterChartRows(
    mockRows,
    { ...baseFilters, onlySaved: true },
    savedSet,
  );
  assert.equal(onlySaved.length, 1);
  assert.equal(onlySaved[0].app.id, 'ios_1');
});

test('filterChartRows sorts NEW entries ahead of incremental rises when sorting by delta', () => {
  const result = filterChartRows(mockRows, {
    ...baseFilters,
    sortBy: 'delta',
  });
  assert.equal(result[0].app.id, 'ios_2');
  assert.equal(result[1].app.id, 'ios_1');
});

test('computeArbitrageSignal flags strong market paired with missing regions', () => {
  const signal = computeArbitrageSignal({ us: 3, de: 8 });
  assert.ok(signal?.includes('US #3'));
  assert.ok(signal?.includes('Open gap'));

  const saturated = computeArbitrageSignal({
    us: 1,
    jp: 2,
    gb: 3,
    de: 4,
    hk: 5,
    tw: 6,
  });
  assert.equal(saturated, null);
});

test('formatRankDelta labels NEW, positive, negative, and zero deltas', () => {
  assert.deepEqual(formatRankDelta(999), { label: 'NEW', direction: 'new' });
  assert.deepEqual(formatRankDelta(7), { label: '+7', direction: 'up' });
  assert.deepEqual(formatRankDelta(-3), { label: '-3', direction: 'down' });
  assert.deepEqual(formatRankDelta(0), { label: '—', direction: 'flat' });
});

test('slugifyAppName produces deterministic SEO slugs', () => {
  assert.equal(
    slugifyAppName('Things 3: To-Do & Tasks!', '904237743'),
    'things-3-to-do-tasks-ios-904237743',
  );
});

test('isSafeHttpUrl rejects javascript and data schemes', () => {
  assert.equal(isSafeHttpUrl('https://github.com/groue/GRDB.swift'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('estimateReadMinutes calculates reading time cleanly', () => {
  const words = Array.from({ length: 420 }, () => 'word').join(' ');
  assert.equal(estimateReadMinutes(words), 2);
  assert.equal(estimateReadMinutes(''), 1);
});

test('extractMarkdownHeadings extracts H2 sections for sticky TOC', () => {
  const md = '## 1. Willingness-to-Pay\nBody\n### Sub\n## 2. Core Loop';
  const headings = extractMarkdownHeadings(md);
  assert.equal(headings.length, 2);
  assert.equal(headings[0].text, '1. Willingness-to-Pay');
  assert.equal(headings[1].id, '2-core-loop');
});

test('isPublishedTeardown gates draft teardowns from public views', () => {
  assert.equal(isPublishedTeardown({ status: 'published' }), true);
  assert.equal(isPublishedTeardown({ status: 'draft' }), false);
});

test('applyRadarPreset configures weekend_solo filters accurately', () => {
  const next = applyRadarPreset(baseFilters, 'weekend_solo');
  assert.equal(next.localOnly, true);
  assert.equal(next.maxDifficulty, 4);
  assert.equal(next.sortBy, 'difficulty');
});

test('estimateMonthlyRevenueRange produces monotonic modeled USD ranges by rank and market', () => {
  const usTop = estimateMonthlyRevenueRange({
    rank: 1,
    price: 9.99,
    currency: 'USD',
    monetizationType: 'paid_upfront',
    ratingCount: 40_000,
    country: 'us',
  });
  const usLower = estimateMonthlyRevenueRange({
    rank: 15,
    price: 9.99,
    currency: 'USD',
    monetizationType: 'paid_upfront',
    ratingCount: 40_000,
    country: 'us',
  });
  const hkTop = estimateMonthlyRevenueRange({
    rank: 1,
    price: 78,
    currency: 'HKD',
    monetizationType: 'paid_upfront',
    ratingCount: 40_000,
    country: 'hk',
  });

  assert.ok(usTop.lowUsd < usTop.highUsd);
  assert.ok(usTop.highUsd > usLower.highUsd);
  assert.ok(usTop.highUsd > hkTop.highUsd);
  assert.ok(usTop.label.endsWith('/mo'));
});

test('computeIndieBreakEven calculates daily and monthly buyers after Apple 15% fee', () => {
  const result = computeIndieBreakEven({
    priceUsd: 10,
    targetMonthlyNetUsd: 3400,
    appleFeeRate: 0.15,
  });
  assert.equal(result.netPerSaleUsd, 8.5);
  assert.equal(result.monthlyBuyersNeeded, 400);
  assert.equal(result.dailyBuyersNeeded, 13.3);
});

test('extractUniqueGenres returns deduplicated alphabetically sorted genres', () => {
  const genres = extractUniqueGenres([
    { primaryGenre: 'Utilities' },
    { primaryGenre: 'Health & Fitness' },
    { primaryGenre: 'Utilities' },
    { primaryGenre: 'Productivity' },
  ]);
  assert.deepEqual(genres, ['Health & Fitness', 'Productivity', 'Utilities']);
});

test('FULL_CATALOG provides exact 500 iOS and 500 Android apps, all with teardown slugs', async () => {
  const { FULL_CATALOG } = await import('../data/catalogLoader');
  const ios = FULL_CATALOG.apps.filter((a) => a.platform === 'ios');
  const aos = FULL_CATALOG.apps.filter((a) => a.platform === 'android');
  assert.equal(ios.length, 500);
  assert.equal(aos.length, 500);
  assert.equal(FULL_CATALOG.apps.length, 1000);
  assert.ok(FULL_CATALOG.apps.every((a) => a.hasTeardown && Boolean(a.teardownSlug)));
});

test('synthesizeDetailedTeardown produces deep 6-section forensic dossier with ASO, code, and risk audit', async () => {
  const { FULL_CATALOG } = await import('../data/catalogLoader');
  const { computeForensicVerdict, synthesizeDetailedTeardown } = await import(
    './teardownSynthesizer'
  );

  const sleepApp = FULL_CATALOG.apps.find(
    (a) => a.storeId === 'com.urbandroid.sleep.full.key',
  );
  assert.ok(sleepApp, 'Sleep as Android Unlock should exist in catalog');
  const sleepRankings = FULL_CATALOG.rankings.filter((r) => r.appId === sleepApp.id);
  const verdict = computeForensicVerdict(sleepApp, sleepRankings);

  // Must classify into Sleep Tracking & Smart Alarm (not generic Productivity) and use sanitized $9.99 price
  assert.equal(verdict.subNicheId, 'sleep_alarm');
  assert.equal(verdict.effectivePriceUsd, 9.99);
  assert.ok(verdict.hijackScore >= 0 && verdict.hijackScore <= 100);

  const td = synthesizeDetailedTeardown(sleepApp, sleepRankings);
  const split = splitTeardownMarkdown(td.markdownContent);

  assert.equal(td.status, 'published');
  assert.equal(split.hasGate, true);
  assert.ok(split.publicMarkdown.includes('## 1.'));
  assert.ok(split.publicMarkdown.includes('## 2.'));
  assert.ok(split.publicMarkdown.includes('## 3.'));
  assert.ok(split.gatedMarkdown.includes('## 4.'));
  assert.ok(split.gatedMarkdown.includes('## 5.'));
  assert.ok(split.gatedMarkdown.includes('## 6.'));
  assert.ok(split.gatedMarkdown.includes('CREATE TABLE'));
  assert.ok(split.gatedMarkdown.includes('```kotlin'));
  assert.ok(split.gatedMarkdown.includes('Conversion Script & ASO Keyword Wedge'));
  assert.ok(estimateReadMinutes(td.markdownContent) >= 6);
  assert.equal(td.painPoints.length, 3);
  assert.ok(td.techStack.framework.includes('Kotlin'));
});

test('computeForensicVerdict flags stale high-demand apps as ZOMBIE_GOLDMINE', async () => {
  const { computeForensicVerdict } = await import('./teardownSynthesizer');
  const staleApp = {
    ...mockRows[0].app,
    id: 'ios_stale_demo',
    bundleId: 'com.legacy.scannerpro',
    name: 'Legacy Scanner Pro',
    primaryGenre: 'Business',
    averageRating: 4.1,
    ratingCount: 18500,
    releaseDate: '2015-03-01',
    currentVersionReleaseDate: '2023-08-15',
    soloBuildDifficulty: 3,
  };
  const verdict = computeForensicVerdict(staleApp, [
    { ...mockRows[0], appId: staleApp.id, price: 7.99, formattedPrice: '$7.99' },
  ]);
  assert.equal(verdict.verdictCode, 'ZOMBIE_GOLDMINE');
  assert.equal(verdict.subNicheId, 'scanner_pdf_ocr');
  assert.ok(verdict.monthsSinceUpdate >= 18);
  assert.ok(verdict.hijackScore >= 70);
});

test('enrichEditorialTeardown upgrades flagship teardowns idempotently with Forensic Scorecard and Section 6', async () => {
  const { FULL_CATALOG } = await import('../data/catalogLoader');
  const { SEED_TEARDOWNS } = await import('../data/seedCatalog');
  const { enrichEditorialTeardown } = await import('./teardownSynthesizer');

  const thingsTd = SEED_TEARDOWNS.find((t) => t.slug.includes('things-3'))!;
  const thingsApp = FULL_CATALOG.apps.find((a) => a.id === thingsTd.appId)!;
  const thingsRankings = FULL_CATALOG.rankings.filter((r) => r.appId === thingsApp.id);

  const enrichedOnce = enrichEditorialTeardown(thingsApp, thingsTd, thingsRankings);
  const enrichedTwice = enrichEditorialTeardown(thingsApp, enrichedOnce, thingsRankings);

  assert.ok(enrichedOnce.markdownContent.includes('Forensic Unit Economics'));
  assert.ok(enrichedOnce.markdownContent.includes('## 6.'));
  assert.ok(enrichedOnce.markdownContent.includes('Conversion Script & ASO Keyword Wedge'));
  assert.equal((enrichedOnce.markdownContent.match(/^## 5\./gm) ?? []).length, 1);
  assert.ok(estimateReadMinutes(enrichedOnce.markdownContent) >= 5);
  // Idempotency: calling twice must not duplicate blocks
  assert.equal(enrichedOnce.markdownContent, enrichedTwice.markdownContent);
});



