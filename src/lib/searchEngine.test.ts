import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyAppRating,
  searchCatalog,
  tagDisplayCount,
  type SearchData,
} from './searchEngine';
import type { GlobalSnapshot } from '../types';

const SNAPSHOT: GlobalSnapshot = {
  schemaVersion: 2,
  fetchedAt: '2026-12-23T02:00:00Z',
  fetchedDate: '2026-12-23',
  previousDate: '2026-12-22',
  source: 'test',
  fxDate: 'test',
  countryCount: 2,
  uniqueAppCount: 5,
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
          { r: 1, id: '101', p: '$2.99', usd: 2.99, cur: 'USD', d: 0 },
          { r: 2, id: '102', p: '$9.99', usd: 9.99, cur: 'USD', d: 1 },
          { r: 3, id: '103', p: '$1.99', usd: 1.99, cur: 'USD', d: 'new' },
          { r: 4, id: '104', p: '$14.99', usd: 14.99, cur: 'USD', d: -1 },
        ],
      },
    },
    jp: {
      code: 'JP',
      iso: '392',
      region: 'apac',
      zh: '日本',
      en: 'Japan',
      lat: 36.2,
      lon: 138.2,
      cur: 'JPY',
      charts: {
        'paid:all': [
          { r: 1, id: '101', p: '¥450', usd: 2.99, cur: 'JPY', d: 0 },
          { r: 2, id: '105', p: '$0.00', usd: 0, cur: 'JPY', d: 0 },
        ],
      },
    },
  },
  apps: {
    '101': {
      id: '101',
      name: 'Shadowrocket',
      developer: 'Shadow Launch',
      icon: '',
      screenshots: [],
      genreId: '6002',
      genreName: 'Utilities',
      rating: 4.7,
      ratingCount: 5400,
      ratingDelta: 10,
      sizeMb: 28,
      version: '2.2',
      releaseDate: '2015-01-01',
      updatedDate: '2026-12-20',
      usPrice: 2.99,
      usFormattedPrice: '$2.99',
      storeUrl: 'https://apps.apple.com/app/id101',
      description: 'Rule based proxy utility client.',
      hasLookup: true,
    },
    '102': {
      id: '102',
      name: 'Pro Shadowrocket Companion',
      developer: 'Helper Studio',
      icon: '',
      screenshots: [],
      genreId: '6002',
      genreName: 'Utilities',
      rating: 3.5,
      ratingCount: 120,
      ratingDelta: null,
      sizeMb: 12,
      version: '1.0',
      releaseDate: '2024-03-01',
      updatedDate: '2026-11-10',
      usPrice: 9.99,
      usFormattedPrice: '$9.99',
      storeUrl: 'https://apps.apple.com/app/id102',
      description: 'Extra utility companion.',
      hasLookup: true,
    },
    '103': {
      id: '103',
      name: 'Pocket Proxy',
      developer: 'Indie Net',
      icon: '',
      screenshots: [],
      genreId: '6002',
      genreName: 'Utilities',
      rating: null,
      ratingCount: 0,
      ratingDelta: null,
      sizeMb: 10,
      version: '1.1',
      releaseDate: '2026-10-01',
      updatedDate: '2026-12-01',
      usPrice: 1.99,
      usFormattedPrice: '$1.99',
      storeUrl: 'https://apps.apple.com/app/id103',
      description: 'Minimal client.',
      hasLookup: true,
    },
    '104': {
      id: '104',
      name: '静默笔记',
      developer: 'Paper Craft',
      icon: '',
      screenshots: [],
      genreId: '6007',
      genreName: 'Productivity',
      rating: null,
      ratingCount: 0,
      ratingDelta: null,
      sizeMb: 45,
      version: '3.0',
      releaseDate: '2023-05-01',
      updatedDate: '2026-12-19',
      usPrice: 14.99,
      usFormattedPrice: '$14.99',
      storeUrl: 'https://apps.apple.com/app/id104',
      description: 'Offline note workspace.',
      hasLookup: false,
    },
    '105': {
      id: '105',
      name: 'Quick Calc',
      developer: 'Zero Dev',
      icon: '',
      screenshots: [],
      genreId: '6002',
      genreName: 'Utilities',
      rating: 4.9,
      ratingCount: 800,
      ratingDelta: 5,
      sizeMb: 5,
      version: '2.0',
      releaseDate: '2022-01-01',
      updatedDate: '2026-12-10',
      usPrice: 0,
      usFormattedPrice: 'Free',
      storeUrl: 'https://apps.apple.com/app/id105',
      description: 'Fast calculator.',
      hasLookup: true,
    },
  },
};

const DATA: SearchData = {
  tags: {
    generatedAt: '2026-12-23T02:00:00Z',
    totalApps: 5,
    tags: [
      { id: 'proxy-vpn', labelZh: '代理与 VPN', labelEn: 'Proxy & VPN', group: 'feature', count: 2, indexable: true },
      { id: 'price-under-3', labelZh: '$3 以下', labelEn: 'Under $3', group: 'price', count: 2, indexable: true },
      { id: 'notes', labelZh: '笔记写作', labelEn: 'Notes', group: 'feature', count: 1, indexable: true },
      { id: 'topic-buyout', labelZh: '买断制', labelEn: 'Buyout', group: 'topic', count: 0, articleCount: 1, indexable: false },
    ],
    appTags: {
      '101': ['proxy-vpn', 'price-under-3'],
      '102': ['proxy-vpn'],
      '103': ['proxy-vpn', 'price-under-3'],
      '104': ['notes'],
      '105': [],
    },
    inverted: {
      'proxy-vpn': ['101', '102', '103'],
      'price-under-3': ['101', '103'],
      notes: ['104'],
    },
    teardownTags: {
      'shadowrocket-proxy-economics': ['proxy-vpn', 'topic-buyout'],
    },
    teardownInverted: {
      'proxy-vpn': ['shadowrocket-proxy-economics'],
      'topic-buyout': ['shadowrocket-proxy-economics'],
    },
  },
  teardowns: [
    {
      slug: 'shadowrocket-proxy-economics',
      title: 'Shadowrocket 代理工具买断长青拆解',
      appId: '101',
      appName: 'Shadowrocket',
      developer: 'Shadow Launch',
      genreId: '6002',
      genreLabel: 'Utilities',
      date: '2026-12-20',
      summary: '为什么一款 $2.99 的实用工具能长期霸占多国付费榜首。',
      wordCount: 1800,
    },
  ],
  searchIndex: null,
};

test('exact app match ranks above substring match', () => {
  const res = searchCatalog(SNAPSHOT, DATA, { query: 'Shadowrocket', locale: 'zh' });
  assert.ok(res.apps.length >= 2);
  assert.equal(res.apps[0].app.id, '101');
  assert.equal(res.apps[1].app.id, '102');
  assert.ok(res.apps[0].score > res.apps[1].score);
});

test('CJK queries match tags, teardowns, and Chinese labels', () => {
  const proxyRes = searchCatalog(SNAPSHOT, DATA, { query: '代理', locale: 'zh' });
  assert.ok(proxyRes.tags.some((t) => t.tag.id === 'proxy-vpn'));
  assert.ok(proxyRes.teardowns.some((td) => td.item.slug === 'shadowrocket-proxy-economics'));
  assert.ok(proxyRes.apps.some((a) => a.app.id === '101'));

  const noteRes = searchCatalog(SNAPSHOT, DATA, { query: '笔记', locale: 'zh' });
  assert.ok(noteRes.tags.some((t) => t.tag.id === 'notes'));
  assert.equal(noteRes.apps[0].app.id, '104');

  const utilRes = searchCatalog(SNAPSHOT, DATA, { query: '工具', locale: 'zh' });
  assert.ok(utilRes.apps.some((a) => a.app.genreId === '6002'));
  assert.ok(utilRes.teardowns.length >= 1);
});

test('tag AND filtering intersects selected tags strictly', () => {
  const res = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'en',
    activeTags: ['proxy-vpn', 'price-under-3'],
  });
  assert.deepEqual(
    res.apps.map((a) => a.app.id).sort(),
    ['101', '103'],
  );
  assert.equal(res.totalAppsMatched, 2);
});

test('rating classification distinguishes unrated from pending honestly', () => {
  assert.equal(classifyAppRating(SNAPSHOT.apps['103']), 'unrated');
  assert.equal(classifyAppRating(SNAPSHOT.apps['104']), 'pending');
  assert.equal(classifyAppRating(SNAPSHOT.apps['101']), 'rated');

  const unratedRes = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    ratingFilter: 'unrated',
  });
  assert.deepEqual(unratedRes.apps.map((a) => a.app.id), ['103']);

  const gapRes = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    ratingFilter: 'gap',
  });
  assert.deepEqual(gapRes.apps.map((a) => a.app.id), ['102']);

  const highRes = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    ratingFilter: 'high',
  });
  assert.deepEqual(highRes.apps.map((a) => a.app.id).sort(), ['101', '105']);
});

test('gracefully falls back when tags and teardowns are empty', () => {
  const emptyData: SearchData = { tags: null, teardowns: [], searchIndex: null };
  const res = searchCatalog(SNAPSHOT, emptyData, { query: '工具', locale: 'zh' });
  assert.equal(res.tags.length, 0);
  assert.equal(res.teardowns.length, 0);
  assert.ok(res.apps.length > 0);
  assert.ok(res.apps.some((a) => a.app.id === '101'));

  const fuzzyRes = searchCatalog(SNAPSHOT, emptyData, { query: 'shdrkt', locale: 'en' });
  assert.ok(fuzzyRes.apps.some((a) => a.app.id === '101'));
});

test('price bands and sorts work as expected', () => {
  const under3 = searchCatalog(SNAPSHOT, DATA, { query: '', locale: 'en', priceBand: 'under3' });
  assert.deepEqual(under3.apps.map((a) => a.app.id).sort(), ['101', '103']);

  const freeOnly = searchCatalog(SNAPSHOT, DATA, { query: '', locale: 'en', priceBand: 'free' });
  assert.deepEqual(freeOnly.apps.map((a) => a.app.id), ['105']);

  const desc = searchCatalog(SNAPSHOT, DATA, { query: '', locale: 'en', sort: 'priceDesc' });
  assert.equal(desc.apps[0].app.id, '104');
  assert.equal(desc.apps[desc.apps.length - 1].app.id, '105');
});

test('teardown tag filtering respects article tags and ignores app-only tags', () => {
  const byTopic = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    activeTags: ['topic-buyout', 'price-under-3'],
  });
  assert.equal(byTopic.totalTeardownsMatched, 1);
  assert.equal(byTopic.teardowns[0].item.slug, 'shadowrocket-proxy-economics');

  const unmatched = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    activeTags: ['notes'],
  });
  // `notes` does not exist in DATA.tags.teardownInverted so article filtering stays intact
  assert.equal(unmatched.totalTeardownsMatched, 1);

  const mismatchedArticleTag = searchCatalog(SNAPSHOT, DATA, {
    query: '',
    locale: 'zh',
    activeTags: ['proxy-vpn', 'topic-buyout'],
  });
  assert.equal(mismatchedArticleTag.totalTeardownsMatched, 1);
});

test('tagDisplayCount returns articleCount for topic tags and count otherwise', () => {
  const topicRes = searchCatalog(SNAPSHOT, DATA, { query: '买断制', locale: 'zh' });
  const topicTag = topicRes.tags.find((hit) => hit.tag.id === 'topic-buyout')?.tag;
  assert.ok(topicTag);
  assert.equal(tagDisplayCount(topicTag), 1);

  const featureTag = DATA.tags!.tags.find((tag) => tag.id === 'proxy-vpn')!;
  assert.equal(tagDisplayCount(featureTag), 2);
});
