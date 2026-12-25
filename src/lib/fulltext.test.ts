import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSnippet,
  highlightSegments,
  parseFulltextQuery,
  scoreFulltextDoc,
  searchFulltext,
  type FulltextDoc,
  type FulltextIndexPayload,
} from './fulltext';

const DOCS: FulltextDoc[] = [
  {
    slug: 'things-3',
    title: 'Things 3 深度拆解：$9.99 买断制任务管理的定价权',
    appId: '904237743',
    appName: 'Things',
    developer: 'Cultured Code',
    genreId: '6007',
    date: '2026-12-20',
    summary: '老牌买断制 GTD 应用如何在订阅时代守住一次性定价。',
    wordCount: 11200,
    tags: ['genre-productivity', 'topic-buyout', 'topic-moat'],
    headings: ['一、定价策略', '二、护城河与迁移成本'],
    body: 'Things 3 坚持一次性买断。任务管理与项目规划是核心场景，用户口碑与留存来自细节打磨。',
  },
  {
    slug: 'shadowrocket',
    title: 'Shadowrocket 深度拆解：代理工具的买断生意经',
    appId: '932747118',
    appName: 'Shadowrocket',
    developer: 'Shadow Launch Technology',
    genreId: '6002',
    date: '2026-12-22',
    summary: '小众代理工具如何靠一次性买断维持长青收入。',
    wordCount: 10050,
    tags: ['genre-utilities', 'topic-buyout'],
    headings: ['一、定价策略', '二、增长与口碑'],
    body: 'Shadowrocket 是 iOS 上的代理与网络调试工具，买断定价配合口碑传播，用户留存很高。',
  },
  {
    slug: 'ableton-note',
    title: 'Ableton Note 深度拆解：随手编曲的采样器',
    appId: '1633243177',
    appName: 'Ableton Note',
    developer: 'Ableton AG',
    genreId: '6011',
    date: '2026-12-26',
    summary: '桌面 DAW 巨头把音乐制作生态延伸到手机端。',
    wordCount: 10035,
    tags: ['genre-music', 'topic-ecosystem'],
    headings: ['一、定价策略', '二、生态协同'],
    body: 'Ableton Note 把采样器与编曲草图带进手机，Highlight 式的硬件联动是生态入口。',
  },
];

const INDEX: FulltextIndexPayload = {
  generatedAt: '2026-12-25T08:40:10.471Z',
  totalDocs: DOCS.length,
  docs: DOCS,
};

test('parseFulltextQuery normalizes case, whitespace and extracts CJK bigrams', () => {
  const parsed = parseFulltextQuery('  Things   3 买断制  ');
  assert.equal(parsed.phrase, 'things 3 买断制');
  assert.deepEqual(parsed.terms, ['things', '3', '买断制']);
  assert.ok(parsed.latinTokens.includes('things'));
  assert.ok(parsed.latinTokens.includes('3') === false); // single-char latin tokens are ignored
  assert.deepEqual(parsed.bigrams.sort(), ['买断', '断制']);

  const empty = parseFulltextQuery('   ');
  assert.equal(empty.phrase, '');
  assert.deepEqual(empty.terms, []);
  assert.deepEqual(empty.bigrams, []);
});

test('searchFulltext with empty query lists docs by date and honors tag AND filters', () => {
  const all = searchFulltext(INDEX, '');
  assert.equal(all.total, 3);
  assert.deepEqual(
    all.hits.map((h) => h.doc.slug),
    ['ableton-note', 'shadowrocket', 'things-3'],
  );
  assert.equal(all.query, '');

  const buyout = searchFulltext(INDEX, '', { tags: ['topic-buyout'] });
  assert.equal(buyout.total, 2);
  assert.deepEqual(new Set(buyout.hits.map((h) => h.doc.slug)), new Set(['things-3', 'shadowrocket']));

  const cross = searchFulltext(INDEX, '', { tags: ['topic-buyout', 'genre-utilities'] });
  assert.equal(cross.total, 1);
  assert.equal(cross.hits[0].doc.slug, 'shadowrocket');

  const limited = searchFulltext(INDEX, '', { limit: 1 });
  assert.equal(limited.hits.length, 1);
  assert.equal(limited.total, 3);

  const byWords = searchFulltext(INDEX, '', { sort: 'wordCount' });
  assert.equal(byWords.hits[0].doc.slug, 'things-3');
});

test('searchFulltext matches title / app / body and ranks the most relevant doc first', () => {
  const things = searchFulltext(INDEX, 'Things');
  assert.equal(things.total, 1);
  assert.equal(things.hits[0].doc.slug, 'things-3');
  assert.ok(things.hits[0].matchedIn.includes('title') || things.hits[0].matchedIn.includes('app'));
  assert.ok(things.hits[0].titleSegments.some((seg) => seg.m));
  assert.ok(things.hits[0].titleSegments.map((seg) => seg.t).join('').includes('Things'));

  const byAppId = searchFulltext(INDEX, '932747118');
  assert.equal(byAppId.total, 1);
  assert.equal(byAppId.hits[0].doc.slug, 'shadowrocket');

  const bodyOnly = searchFulltext(INDEX, '采样器');
  assert.equal(bodyOnly.total, 1);
  assert.equal(bodyOnly.hits[0].doc.slug, 'ableton-note');
  assert.ok(bodyOnly.hits[0].matchedIn.includes('body'));
  assert.ok(bodyOnly.hits[0].snippet.some((seg) => seg.m));
  assert.ok(bodyOnly.hits[0].snippet.map((seg) => seg.t).join('').includes('采样器'));
});

test('searchFulltext requires every term (AND semantics) and reports totals before limit', () => {
  const both = searchFulltext(INDEX, '买断 代理');
  assert.equal(both.total, 1);
  assert.equal(both.hits[0].doc.slug, 'shadowrocket');

  const limited = searchFulltext(INDEX, '买断', { limit: 1 });
  assert.equal(limited.hits.length, 1);
  assert.equal(limited.total, 2);

  const none = searchFulltext(INDEX, '买断 量子计算');
  assert.equal(none.total, 0);
  assert.deepEqual(none.hits, []);
});

test('searchFulltext combines text query with tag filters and tag matches', () => {
  const filtered = searchFulltext(INDEX, '买断', { tags: ['topic-buyout'], limit: 10 });
  assert.equal(filtered.total, 2);

  const narrowed = searchFulltext(INDEX, '买断', { tags: ['genre-productivity'] });
  assert.equal(narrowed.total, 1);
  assert.equal(narrowed.hits[0].doc.slug, 'things-3');

  const tagBoost = searchFulltext(INDEX, '定价', {
    queryMatchedTagIds: new Set(['topic-buyout']),
  });
  assert.equal(tagBoost.total, 3);
  assert.ok(tagBoost.hits.every((h) => h.doc.body.length > 0));
});

test('CJK bigram coverage threshold rejects weak partial matches', () => {
  const parsed = parseFulltextQuery('采样神器');
  assert.equal(scoreFulltextDoc(DOCS[2], parsed), null); // only "采样" matches (1/3 bigrams < 0.6)

  const good = parseFulltextQuery('采样器');
  const scored = scoreFulltextDoc(DOCS[2], good);
  assert.ok(scored && scored.score > 0);
  assert.ok(scored.matchedIn.includes('body'));
});

test('highlightSegments is case-insensitive, non-overlapping and never emits HTML', () => {
  const segs = highlightSegments('Things 3 things THINGS', ['things']);
  assert.equal(segs.map((s) => s.t).join(''), 'Things 3 things THINGS');
  assert.deepEqual(
    segs.filter((s) => s.m).map((s) => s.t),
    ['Things', 'things', 'THINGS'],
  );
  assert.ok(segs.filter((s) => s.m).every((s) => !s.t.includes('<')));

  const plain = highlightSegments('no match here', ['zzz']);
  assert.deepEqual(plain, [{ t: 'no match here', m: false }]);

  const empty = highlightSegments('', ['things']);
  assert.deepEqual(empty, []);
});

test('buildSnippet centers on the match and bounds the excerpt length', () => {
  const long = `${'前置内容。'.repeat(40)}这里出现关键词采样器以及更多上下文。${'后续内容。'.repeat(60)}`;
  const doc: FulltextDoc = { ...DOCS[2], body: long };
  const snippet = buildSnippet(doc, ['采样器']);
  const text = snippet.map((s) => s.t).join('');
  assert.ok(text.includes('采样器'));
  assert.ok(text.startsWith('…'));
  assert.ok(text.endsWith('…'));
  assert.ok(text.length < 320, `snippet too long: ${text.length}`);
  assert.ok(snippet.some((s) => s.m && s.t === '采样器'));
});

test('scoreFulltextDoc returns null for an empty phrase and handles missing docs', () => {
  assert.equal(scoreFulltextDoc(DOCS[0], parseFulltextQuery('')), null);
  assert.equal(scoreFulltextDoc(DOCS[0], parseFulltextQuery('不存在词组')), null);
  const empty = searchFulltext(null, 'things');
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.hits, []);
});
