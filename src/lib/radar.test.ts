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

test('synthesizeDetailedTeardown produces complete 5-section report with auth split and platform stack', async () => {
  const { FULL_CATALOG } = await import('../data/catalogLoader');
  const { synthesizeDetailedTeardown } = await import('./teardownSynthesizer');

  const sampleAos = FULL_CATALOG.apps.find((a) => a.platform === 'android')!;
  const aosRankings = FULL_CATALOG.rankings.filter((r) => r.appId === sampleAos.id);
  const td = synthesizeDetailedTeardown(sampleAos, aosRankings);
  const split = splitTeardownMarkdown(td.markdownContent);

  assert.equal(td.status, 'published');
  assert.equal(split.hasGate, true);
  assert.ok(split.publicMarkdown.includes('## 1.'));
  assert.ok(split.gatedMarkdown.includes('## 4.'));
  assert.ok(split.gatedMarkdown.includes('CREATE TABLE'));
  assert.equal(td.painPoints.length, 3);
  assert.ok(td.techStack.framework.includes('Kotlin'));
});


