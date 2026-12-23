// Unit test for fetch-global-charts.mjs mergePaidAllChart (fixture-based, no network).
// Run: node scripts/test-merge.mjs
import fs from 'node:fs';

const code = fs.readFileSync(new URL('./fetch-global-charts.mjs', import.meta.url), 'utf8');

// Extract the pure function without executing main()
const fnMatch = code.match(/function mergePaidAllChart[\s\S]*?\n}\n/);
if (!fnMatch) throw new Error('mergePaidAllChart not found in source');
const mergePaidAllChart = new Function(fnMatch[0] + '; return mergePaidAllChart;')();

const mk = (id, extra = {}) => ({
  rank: 0, id, name: 'App_' + id, developer: 'D', priceLabel: '$9', priceAmount: 9,
  currency: 'USD', priceUsd: 9, genreId: '6007', icon: '', storeUrl: '', ...extra,
});

// RSS head: 6 exact rows
const rssRows = [1, 2, 3, 4, 5, 6].map((i) => mk('rss' + i, { rank: i }));

// Genre A: rows 1,2 anchor to global ranks 1,3; rows 3,4 are tail candidates
// Genre B: rows 1,2 both tail candidates
const genreCharts = new Map();
genreCharts.set('6007', [mk('rss1', { rank: 1 }), mk('rss3', { rank: 3 }), mk('gA1', { rank: 3, genreId: '6007' }), mk('gA2', { rank: 4, genreId: '6007' })]);
genreCharts.set('6002', [mk('gB1', { rank: 1, genreId: '6002' }), mk('gB2', { rank: 2, genreId: '6002' })]);

// AMT: row1 = rss2 (already exact), row2 = gB1 (dupe w/ genre), row3 = amt_only (new)
const amtRows = [mk('rss2', { rank: 1 }), mk('gB1', { rank: 2 }), mk('amt1', { rank: 3 })];

const { rows, stats } = mergePaidAllChart(rssRows, amtRows, genreCharts, 500);

const assert = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); };

assert(rows.length === 11, `expected 11 rows (6 head + 5 tail), got ${rows.length}`);
assert(rows[0].id === 'rss1' && rows[5].id === 'rss6', 'head order preserved');
assert(rows.slice(0, 6).every((r) => !r.estimated), 'head rows are exact');
assert(rows.slice(6).every((r) => r.estimated), 'tail rows flagged estimated');
const ids = rows.map((r) => r.id);
assert(new Set(ids).size === ids.length, 'no duplicate ids');
assert(ids.includes('amt1'), 'AMT-only app merged');
assert(ids.includes('gA1') && ids.includes('gB2'), 'genre tail candidates merged');
// ranks contiguous 1..N
rows.forEach((r, i) => assert(r.rank === i + 1, `rank contiguity broken at ${i}`));
assert(stats.exact === 6 && stats.total === 11, 'stats correct');
// tail count split matches
assert(stats.amtTail + stats.genreTail === 5, 'tail sources sum');

// Depth cap: target 8 → 6 head + 2 tail only
const capped = mergePaidAllChart(rssRows, amtRows, genreCharts, 8);
assert(capped.rows.length === 8, 'depth cap respected');

// Empty genre charts + no AMT → chart equals RSS head
const solo = mergePaidAllChart(rssRows, null, new Map(), 500);
assert(solo.rows.length === 6 && !solo.rows[0].estimated, 'rss-only passthrough');

// Empty RSS head → all 8 unique candidates become tail, still contiguous ranks
const headless = mergePaidAllChart([], amtRows, genreCharts, 500);
assert(headless.rows.length === 8, `headless merge uses all candidates (got ${headless.rows.length})`);
headless.rows.forEach((r, i) => assert(r.rank === i + 1, 'headless rank contiguity'));
assert(headless.rows.every((r) => r.estimated), 'headless rows all estimated');

console.log('mergePaidAllChart: ALL TESTS PASS (11 rows, dedupe, cap, passthrough, headless)');
