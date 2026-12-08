import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeNextFourHourSlot,
  computeRemainingMs,
  computeScanDeltaSignals,
  formatCountdown,
  isScanDue,
  SCAN_INTERVAL_HOURS,
} from './scheduler';
import type { AppRecord, DailyRanking } from '../types/radar';

test('computeNextFourHourSlot aligns strictly to next 4-hour UTC slot', () => {
  const t1 = Date.parse('2026-12-08T01:15:30.000Z');
  assert.equal(computeNextFourHourSlot(t1), '2026-12-08T04:00:00.000Z');

  // Exact boundary advances to the next 4h slot
  const t2 = Date.parse('2026-12-08T04:00:00.000Z');
  assert.equal(computeNextFourHourSlot(t2), '2026-12-08T08:00:00.000Z');

  // Late evening rolls over to 00:00 next day
  const t3 = Date.parse('2026-12-08T21:59:59.000Z');
  assert.equal(computeNextFourHourSlot(t3), '2026-12-09T00:00:00.000Z');
});

test('formatCountdown formats HH:MM:SS and clamps negatives to 00:00:00', () => {
  assert.equal(formatCountdown(3 * 3600 * 1000 + 42 * 60 * 1000 + 8 * 1000), '03:42:08');
  assert.equal(formatCountdown(59 * 1000), '00:00:59');
  assert.equal(formatCountdown(-5000), '00:00:00');
  assert.equal(
    computeRemainingMs('2026-12-08T08:00:00.000Z', Date.parse('2026-12-08T07:30:00.000Z')),
    30 * 60 * 1000,
  );
});

test('isScanDue enforces 4-hour staleness threshold', () => {
  const now = Date.parse('2026-12-08T12:00:00.000Z');
  assert.equal(SCAN_INTERVAL_HOURS, 4);
  assert.equal(isScanDue(null, now), true);
  assert.equal(isScanDue('2026-12-08T09:00:00.000Z', now), false); // 3h ago
  assert.equal(isScanDue('2026-12-08T08:00:00.000Z', now), true); // exactly 4h ago
  assert.equal(isScanDue('2026-12-08T07:59:59.000Z', now), true); // > 4h ago
});

test('computeScanDeltaSignals detects new entries, rank surges, and price shifts', () => {
  const apps: AppRecord[] = [
    {
      id: 'ios_101',
      platform: 'ios',
      storeId: '101',
      bundleId: 'com.test.alpha',
      name: 'Alpha Focus',
      developer: 'Indie Studio',
      iconUrl: '',
      iconAccent: '#1D4ED8',
      screenshots: [],
      storeUrl: 'https://apps.apple.com/us/app/id101',
      primaryGenre: 'Productivity',
      averageRating: 4.8,
      ratingCount: 2500,
      fileSizeBytes: 25_000_000,
      releaseDate: '2024-01-01',
      currentVersionReleaseDate: '2026-11-01',
      monetizationType: 'paid_upfront',
      soloBuildDifficulty: 3,
      backendDependency: 'local_only',
      estimatedMvpWeeks: 3,
      hasTeardown: true,
      teardownSlug: 'alpha-focus-ios-101',
    },
    {
      id: 'ios_102',
      platform: 'ios',
      storeId: '102',
      bundleId: 'com.test.beta',
      name: 'Beta Audio',
      developer: 'Audio Lab',
      iconUrl: '',
      iconAccent: '#0F766E',
      screenshots: [],
      storeUrl: 'https://apps.apple.com/us/app/id102',
      primaryGenre: 'Music',
      averageRating: 4.7,
      ratingCount: 1900,
      fileSizeBytes: 40_000_000,
      releaseDate: '2024-02-01',
      currentVersionReleaseDate: '2026-11-10',
      monetizationType: 'paid_upfront',
      soloBuildDifficulty: 4,
      backendDependency: 'local_only',
      estimatedMvpWeeks: 4,
      hasTeardown: true,
      teardownSlug: 'beta-audio-ios-102',
    },
    {
      id: 'ios_103',
      platform: 'ios',
      storeId: '103',
      bundleId: 'com.test.gamma',
      name: 'Gamma Scan',
      developer: 'Doc Tools',
      iconUrl: '',
      iconAccent: '#B45309',
      screenshots: [],
      storeUrl: 'https://apps.apple.com/us/app/id103',
      primaryGenre: 'Utilities',
      averageRating: 4.6,
      ratingCount: 1100,
      fileSizeBytes: 20_000_000,
      releaseDate: '2024-03-01',
      currentVersionReleaseDate: '2026-11-12',
      monetizationType: 'paid_upfront',
      soloBuildDifficulty: 3,
      backendDependency: 'local_only',
      estimatedMvpWeeks: 2,
      hasTeardown: true,
      teardownSlug: 'gamma-scan-ios-103',
    },
  ];

  const prevRankings: DailyRanking[] = [
    {
      appId: 'ios_101',
      country: 'us',
      chartType: 'top_paid',
      rank: 12,
      rankDelta: 0,
      price: 4.99,
      currency: 'USD',
      formattedPrice: '$4.99',
      snapshotDate: '2026-12-08',
    },
    {
      appId: 'ios_102',
      country: 'us',
      chartType: 'top_paid',
      rank: 5,
      rankDelta: 0,
      price: 9.99,
      currency: 'USD',
      formattedPrice: '$9.99',
      snapshotDate: '2026-12-08',
    },
  ];

  const nextRankings: DailyRanking[] = [
    {
      appId: 'ios_101',
      country: 'us',
      chartType: 'top_paid',
      rank: 4,
      rankDelta: 8,
      price: 4.99,
      currency: 'USD',
      formattedPrice: '$4.99',
      snapshotDate: '2026-12-08',
    },
    {
      appId: 'ios_102',
      country: 'us',
      chartType: 'top_paid',
      rank: 5,
      rankDelta: 0,
      price: 12.99,
      currency: 'USD',
      formattedPrice: '$12.99',
      snapshotDate: '2026-12-08',
    },
    {
      appId: 'ios_103',
      country: 'jp',
      chartType: 'top_paid',
      rank: 3,
      rankDelta: 999,
      price: 800,
      currency: 'JPY',
      formattedPrice: '¥800',
      snapshotDate: '2026-12-08',
    },
  ];

  const signals = computeScanDeltaSignals(
    prevRankings,
    nextRankings,
    apps,
    '2026-12-08T08:00:00.000Z',
    10,
  );

  assert.equal(signals.length, 3);
  assert.equal(signals[0].kind, 'new_entry');
  assert.equal(signals[0].appId, 'ios_103');
  assert.equal(signals[1].kind, 'rank_surge');
  assert.equal(signals[1].rankDelta, 8);
  assert.equal(signals[2].kind, 'price_shift');
  assert.match(signals[2].headline, /\$9\.99 → \$12\.99/);
});
