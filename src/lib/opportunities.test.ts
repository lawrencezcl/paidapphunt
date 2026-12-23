import assert from 'node:assert/strict';
import test from 'node:test';
import type { GlobalSnapshot } from '../types';
import {
  computeOpportunityRadar,
  computeUsCategoryTop20Medians,
  diffSavedSnapshot,
  getCategoryPriceComparison,
  medianNumber,
} from './opportunities.ts';

function makeSnapshot(): GlobalSnapshot {
  const apps: GlobalSnapshot['apps'] = {
    a1: {
      id: 'a1', name: 'NewHit', developer: 'Dev1', icon: '', screenshots: [], genreId: '6007', genreName: 'Productivity',
      rating: 4.5, ratingCount: 120, ratingDelta: null, sizeMb: 20, version: '1.2', releaseDate: '2026-01-01', updatedDate: '2026-12-20',
      usPrice: 4.99, usFormattedPrice: '$4.99', storeUrl: 'https://apps.apple.com/us/app/a1/id1', description: '', hasLookup: true,
    },
    a2: {
      id: 'a2', name: 'LowRatingStar', developer: 'Dev2', icon: '', screenshots: [], genreId: '6007', genreName: 'Productivity',
      rating: 3.7, ratingCount: 540, ratingDelta: null, sizeMb: 30, version: '2.0', releaseDate: '2022-01-01', updatedDate: '2026-11-11',
      usPrice: 9.99, usFormattedPrice: '$9.99', storeUrl: 'https://apps.apple.com/us/app/a2/id2', description: '', hasLookup: true,
    },
    a3: {
      id: 'a3', name: 'BudgetUtil', developer: 'Dev3', icon: '', screenshots: [], genreId: '6007', genreName: 'Productivity',
      rating: 4.8, ratingCount: 90, ratingDelta: null, sizeMb: 10, version: '1.0', releaseDate: '2026-10-01', updatedDate: '2026-12-10',
      usPrice: 1.99, usFormattedPrice: '$1.99', storeUrl: 'https://apps.apple.com/us/app/a3/id3', description: '', hasLookup: true,
    },
    free1: {
      id: 'free1', name: 'FreeStuff', developer: 'Dev4', icon: '', screenshots: [], genreId: '6007', genreName: 'Productivity',
      rating: 3.1, ratingCount: 10, ratingDelta: null, sizeMb: 5, version: '1.0', releaseDate: '2025-01-01', updatedDate: '2026-01-01',
      usPrice: 0, usFormattedPrice: 'Free', storeUrl: 'https://apps.apple.com/us/app/f1/id4', description: '', hasLookup: true,
    },
  };

  return {
    schemaVersion: 2,
    fetchedAt: '2026-12-23T00:00:00Z',
    fetchedDate: '2026-12-23',
    previousDate: '2026-12-22',
    source: 'test',
    fxDate: 'test',
    countryCount: 3,
    uniqueAppCount: 4,
    feedsOk: 3,
    feedsTotal: 3,
    apps,
    markets: {
      us: {
        code: 'US', iso: '840', region: 'na', zh: '美国', en: 'United States', lat: 38, lon: -97, cur: 'USD',
        charts: {
          'paid:6007': [
            { r: 1, id: 'a1', p: '$4.99', usd: 4.99, cur: 'USD', d: 'new' },
            { r: 2, id: 'a2', p: '$9.99', usd: 9.99, cur: 'USD', d: 0 },
            { r: 3, id: 'a3', p: '$1.99', usd: 1.99, cur: 'USD', d: 2 },
            { r: 4, id: 'free1', p: 'Free', usd: 0, cur: 'USD', d: 'new' },
          ],
        },
      },
      jp: {
        code: 'JP', iso: '392', region: 'apac', zh: '日本', en: 'Japan', lat: 36, lon: 138, cur: 'JPY',
        charts: {
          'paid:6007': [
            { r: 1, id: 'a2', p: '¥1,500', usd: 9.75, cur: 'JPY', d: 0 },
            { r: 2, id: 'a3', p: '¥300', usd: 1.95, cur: 'JPY', d: 'new' },
          ],
        },
      },
      de: {
        code: 'DE', iso: '276', region: 'eu', zh: '德国', en: 'Germany', lat: 51, lon: 10, cur: 'EUR',
        charts: {
          'paid:6007': [
            { r: 2, id: 'a2', p: '9,99 €', usd: 10.49, cur: 'EUR', d: 0 },
            { r: 3, id: 'free1', p: 'Free', usd: 0, cur: 'EUR', d: 'new' },
          ],
        },
      },
    },
  };
}

test('computeOpportunityRadar filters free apps and detects low-rating high-reach opportunities', () => {
  const snap = makeSnapshot();
  const radar = computeOpportunityRadar(snap, 8);
  assert.deepEqual(radar.newEntries.map((x) => x.app.id), ['a1', 'a3']);
  assert.deepEqual(radar.lowRatingHighReach.map((x) => x.app.id), ['a2']);
  assert.ok(radar.lowReviewTop10.every((x) => x.app.id !== 'free1'));
});

test('medianNumber and US category Top 20 median exclude zero/mixed currencies', () => {
  assert.equal(medianNumber([9.99, 1.99, 4.99]), 4.99);
  assert.equal(medianNumber([2, 4, 6, 8]), 5);
  assert.equal(medianNumber([0, -1]), null);

  const snap = makeSnapshot();
  // Add a mixed-currency row to ensure it's excluded
  snap.markets.us.charts['paid:6007'].push({ r: 5, id: 'a2', p: '¥5,000', usd: 99, cur: 'JPY', d: 0 });
  const medians = computeUsCategoryTop20Medians(snap);
  assert.deepEqual(medians.get('6007'), { medianUsd: 4.99, sampleCount: 3 });

  const cmp = getCategoryPriceComparison(snap, snap.apps.a2);
  assert.ok(cmp);
  assert.equal(cmp.medianUsd, 4.99);
  assert.equal(cmp.diffPct, 100);
});

test('diffSavedSnapshot reports rank, version, price, and reach deltas', () => {
  const snap = makeSnapshot();
  const diff = diffSavedSnapshot(
    { price: '$7.99', priceUsd: 7.99, version: '1.1', bestRank: 10, countryCount: 1, savedAt: '2026-12-20' },
    snap.apps.a1,
    [{ countryKey: 'us', countryCode: 'US', countryZh: '美国', countryEn: 'United States', chartKey: 'paid:6007', rank: 1, priceLabel: '$4.99', priceUsd: 4.99, delta: 'new' }],
  );
  assert.deepEqual(diff, {
    rankDelta: 9,
    versionChanged: { from: '1.1', to: '1.2' },
    priceChanged: { from: '$7.99', to: '$4.99' },
    reachDelta: null,
  });
});
