import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildChartKey,
  buildDirectoryEntries,
  computeMarketMetrics,
  computeNextDailySyncUtc,
  filterAndSortDirectory,
  formatCompactNumber,
  formatCountdownMs,
  resolveMarketChart,
} from './analytics';
import type { GlobalSnapshot } from '../types';

const SAMPLE: GlobalSnapshot = {
  schemaVersion: 2,
  fetchedAt: '2026-12-22T02:00:00Z',
  fetchedDate: '2026-12-22',
  previousDate: '2026-12-21',
  source: 'test',
  fxDate: 'test',
  countryCount: 2,
  uniqueAppCount: 3,
  feedsOk: 4,
  feedsTotal: 4,
  markets: {
    us: {
      code: 'US',
      iso: '840',
      region: 'na',
      zh: '美国',
      en: 'United States',
      lat: 38.5,
      lon: -97,
      cur: 'USD',
      charts: {
        'paid:all': [
          { r: 1, id: '1', p: '$9.99', usd: 9.99, cur: 'USD', d: 2 },
          { r: 2, id: '2', p: '$4.99', usd: 4.99, cur: 'USD', d: 'new' },
        ],
        'paid:6007': [{ r: 1, id: '2', p: '$4.99', usd: 4.99, cur: 'USD', d: 0 }],
      },
    },
    ch: {
      code: 'CH',
      iso: '756',
      region: 'eu',
      zh: '瑞士',
      en: 'Switzerland',
      lat: 46.8,
      lon: 8.2,
      cur: 'CHF',
      charts: {
        'paid:all': [
          { r: 1, id: '1', p: 'CHF 10.00', usd: 11.2, cur: 'CHF', d: 0 },
          { r: 2, id: '3', p: 'CHF 20.00', usd: 22.4, cur: 'CHF', d: -1 },
        ],
      },
    },
  },
  apps: {
    '1': {
      id: '1',
      name: 'Alpha Note',
      developer: 'Maker A',
      icon: '',
      screenshots: [],
      genreId: '6007',
      genreName: 'Productivity',
      rating: 4.8,
      ratingCount: 1500,
      ratingDelta: 12,
      sizeMb: 20,
      version: '1.0',
      releaseDate: '2025-01-01',
      updatedDate: '2026-12-20',
      usPrice: 9.99,
      usFormattedPrice: '$9.99',
      storeUrl: 'https://apps.apple.com/app/id1',
      description: 'Desc',
      hasLookup: true,
    },
    '2': {
      id: '2',
      name: 'Beta Tool',
      developer: 'Maker B',
      icon: '',
      screenshots: [],
      genreId: '6007',
      genreName: 'Productivity',
      rating: 3.4,
      ratingCount: 90,
      ratingDelta: null,
      sizeMb: 12,
      version: '2.0',
      releaseDate: '2025-05-01',
      updatedDate: '2026-12-22',
      usPrice: 4.99,
      usFormattedPrice: '$4.99',
      storeUrl: 'https://apps.apple.com/app/id2',
      description: 'Desc',
      hasLookup: true,
    },
    '3': {
      id: '3',
      name: 'Swiss Utility',
      developer: 'Maker C',
      icon: '',
      screenshots: [],
      genreId: '6002',
      genreName: 'Utilities',
      rating: 4.1,
      ratingCount: 400,
      ratingDelta: 3,
      sizeMb: 40,
      version: '3.0',
      releaseDate: '2024-05-01',
      updatedDate: '2026-11-10',
      usPrice: 19.99,
      usFormattedPrice: '$19.99',
      storeUrl: 'https://apps.apple.com/app/id3',
      description: 'Desc',
      hasLookup: true,
    },
  },
};

test('buildChartKey maps channels cleanly', () => {
  assert.equal(buildChartKey('paid', '6007'), 'paid:6007');
  assert.equal(buildChartKey('grossing', '6007'), 'grossing:6007');
  assert.equal(buildChartKey('grossing', '6002'), 'grossing:all');
  assert.equal(buildChartKey('free', '6007'), 'free:all');
});

test('resolveMarketChart falls back gracefully when niche chart missing', () => {
  const res = resolveMarketChart(SAMPLE.markets.ch, 'paid', '6007');
  assert.equal(res.isFallback, true);
  assert.equal(res.key, 'paid:all');
  assert.equal(res.rows.length, 2);
});

test('computeMarketMetrics ranks CH above US on price heat', () => {
  const map = computeMarketMetrics(SAMPLE, 'paid', 'all', 'price');
  assert.ok((map.get('ch')?.avgUsd ?? 0) > (map.get('us')?.avgUsd ?? 0));
  assert.equal(map.get('ch')?.heatNorm, 1);
});

test('buildDirectoryEntries aggregates cross-country reach accurately', () => {
  const entries = buildDirectoryEntries(SAMPLE, 'paid', 'all', 'all');
  const alpha = entries.find((e) => e.app.id === '1');
  assert.ok(alpha);
  assert.equal(alpha.countryCount, 2);
  assert.equal(alpha.bestRank, 1);
  assert.equal(alpha.minPriceUsd, 9.99);
  assert.equal(alpha.maxPriceUsd, 11.2);
});

test('filterAndSortDirectory handles low-rating sort and price tier', () => {
  const entries = buildDirectoryEntries(SAMPLE, 'paid', 'all', 'all');
  const sortedLow = filterAndSortDirectory(entries, {
    query: '',
    priceTier: 'all',
    sortBy: 'rating_asc',
  });
  assert.equal(sortedLow[0].app.id, '2');

  const highOnly = filterAndSortDirectory(entries, {
    query: '',
    priceTier: 'high',
    sortBy: 'price_desc',
  });
  assert.equal(highOnly.length, 2);
  assert.equal(highOnly[0].app.id, '3');
});

test('formatCompactNumber formats thousands and millions', () => {
  assert.equal(formatCompactNumber(850), '850');
  assert.equal(formatCompactNumber(12400), '12.4K');
  assert.equal(formatCompactNumber(2350000), '2.4M');
});

test('computeNextDailySyncUtc targets next 02:00 UTC slot', () => {
  const before = Date.UTC(2026, 11, 22, 1, 30, 0);
  assert.equal(computeNextDailySyncUtc(before, 2), Date.UTC(2026, 11, 22, 2, 0, 0));

  const after = Date.UTC(2026, 11, 22, 14, 0, 0);
  assert.equal(computeNextDailySyncUtc(after, 2), Date.UTC(2026, 11, 23, 2, 0, 0));
});

test('formatCountdownMs formats HH:MM:SS cleanly', () => {
  assert.equal(formatCountdownMs(3661_000), '01:01:01');
  assert.equal(formatCountdownMs(0), '00:00:00');
  assert.equal(formatCountdownMs(-5000), '00:00:00');
});
