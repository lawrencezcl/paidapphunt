#!/usr/bin/env node
/**
 * Assertions for controlled tag taxonomy & search index.
 * Run: node scripts/test-tags.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const charts = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/global-charts.json'), 'utf8'));
const tagsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/tags.json'), 'utf8'));
const searchData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/search-index.json'), 'utf8'));

const chartAppIds = Object.keys(charts.apps);
assert.equal(tagsData.totalApps, chartAppIds.length, 'tags.json totalApps must match global-charts.json');
assert.equal(searchData.apps.length, chartAppIds.length, 'search-index.json apps count must match global-charts.json');
assert.equal(Object.keys(tagsData.appTags).length, chartAppIds.length, 'appTags length must match global-charts.json');

// Zero duplicate tag IDs, taxonomy size in curated band, indexable <= 60 and excludes quality
const tagIds = tagsData.tags.map((t) => t.id);
assert.equal(new Set(tagIds).size, tagIds.length, 'Zero duplicate tag IDs');
assert.ok(tagIds.length >= 60 && tagIds.length <= 95, `Expected 60–95 tags, got ${tagIds.length}`);

const indexableTags = tagsData.tags.filter((t) => t.indexable);
assert.ok(indexableTags.length <= 60, `indexable tag count must be <= 60, got ${indexableTags.length}`);
for (const t of indexableTags) {
  assert.notEqual(t.group, 'quality', `quality tag must not be indexable: ${t.id}`);
  assert.ok(t.count >= 15, `indexable tag ${t.id} must have count >= 15, got ${t.count}`);
}

// Every tag count matches inverted[tagId].length, with zero duplicate app IDs per tag
for (const t of tagsData.tags) {
  const list = tagsData.inverted[t.id];
  assert.ok(Array.isArray(list), `inverted[${t.id}] must be an array`);
  assert.equal(t.count, list.length, `count mismatch for ${t.id}: ${t.count} !== ${list.length}`);
  assert.equal(new Set(list).size, list.length, `duplicate app IDs inside inverted[${t.id}]`);
}

// Search index tuple shape integrity & uniqueness
const searchIds = new Set();
for (const tuple of searchData.apps) {
  assert.equal(tuple.length, 11, `Expected 11-element tuple for ${tuple[0]}`);
  const [id, , , , usPrice, ratingOrNull, ratingCount, hasLookupNum, countryCount, , tagArr] = tuple;
  assert.ok(!searchIds.has(id), `duplicate app id in search-index.json: ${id}`);
  searchIds.add(id);
  assert.equal(typeof usPrice, 'number');
  assert.ok(ratingOrNull === null || typeof ratingOrNull === 'number');
  assert.equal(typeof ratingCount, 'number');
  assert.ok(hasLookupNum === 0 || hasLookupNum === 1);
  assert.ok(countryCount >= 1, `app ${id} has countryCount ${countryCount}`);
  assert.deepEqual(tagArr, tagsData.appTags[id], `tagIdsArray mismatch for ${id}`);
  if (hasLookupNum === 0) assert.equal(ratingOrNull, null, `unlooked-up app ${id} must have null rating`);
  if (hasLookupNum === 1 && ratingCount === 0) assert.equal(ratingOrNull, null, `zero-review app ${id} must have null rating`);
}

// Shadowrocket (932747118) accuracy
const srTags = tagsData.appTags['932747118'];
assert.ok(Array.isArray(srTags), 'Shadowrocket must exist in appTags');
assert.ok(srTags.includes('proxy-vpn'), `Shadowrocket must have proxy-vpn, got ${srTags}`);
assert.ok(srTags.includes('genre-utilities'), `Shadowrocket must have genre-utilities, got ${srTags}`);
assert.ok(!srTags.includes('scanner-ocr'), `Shadowrocket must NOT have scanner-ocr, got ${srTags}`);
assert.ok(!srTags.some((t) => t.startsWith('game-')), `Shadowrocket must NOT have game-* tags, got ${srTags}`);

// BusyCal must NOT get proxy-vpn
const busyCalEntry = Object.values(charts.apps).find((a) => /BusyCal/i.test(a.name));
if (busyCalEntry) {
  const bcTags = tagsData.appTags[busyCalEntry.id];
  assert.ok(!bcTags.includes('proxy-vpn'), `BusyCal (${busyCalEntry.id}) must NOT have proxy-vpn, got ${bcTags}`);
  assert.ok(bcTags.includes('calendar'), `BusyCal (${busyCalEntry.id}) should have calendar, got ${bcTags}`);
}

// Streaks must NOT get scanner-ocr
const streaksEntry = Object.values(charts.apps).find((a) => /^Streaks$/i.test(a.name));
if (streaksEntry) {
  const stTags = tagsData.appTags[streaksEntry.id];
  assert.ok(!stTags.includes('scanner-ocr'), `Streaks (${streaksEntry.id}) must NOT have scanner-ocr, got ${stTags}`);
  assert.ok(stTags.includes('habit'), `Streaks (${streaksEntry.id}) should have habit, got ${stTags}`);
}

// No classic false positives from v1 substring bugs
for (const [appId, tList] of Object.entries(tagsData.appTags)) {
  const name = charts.apps[appId]?.name || '';
  if (tList.includes('coding-dev') && /planner/i.test(name) && !/\b(?:lan|ssh|git|sql|code|python|terminal|dev|wifi|wi-?fi|ip|dns|tcp|udp|hex|regex|http|api|ping)\b/i.test(name)) {
    assert.fail(`False positive coding-dev on planner app: ${name} (${appId})`);
  }
  if (tList.includes('proxy-vpn') && !/vpn|proxy|proxies|shadowrocket|shadowsocks|v2ray|vmess|vless|trojan|quantumult|stash|loon|sing[\s-]?box|hysteria|wireguard|openvpn|tailscale|socks[45]|socks\s*proxy|adblock|ad[\s-]?block|adblocker|adguard|firewall|dnscloak|clash|tor\b|surge\s+(?:\d|proxy|mac|ios|enterprise)|^surge$|代理|小火箭|广告拦截|翻墙/i.test(name)) {
    assert.fail(`Suspicious proxy-vpn tag on: ${name} (${appId})`);
  }
}

// Regression guards for false positives caught during corpus audit
const expectAbsent = [
  ['1092653027', 'proxy-vpn', 'Fox in Socks by Dr. Seuss'],
  ['1447509164', 'proxy-vpn', 'Freya • Surge Timer'],
];
for (const [id, tagId, label] of expectAbsent) {
  if (tagsData.appTags[id]) {
    assert.ok(!tagsData.appTags[id].includes(tagId), `${label} (${id}) must NOT have ${tagId}`);
  }
}
for (const a of Object.values(charts.apps)) {
  if (/Forex Strength Meter/i.test(a.name)) assert.ok(!tagsData.appTags[a.id].includes('fitness'), `Forex Strength Meter must NOT have fitness`);
  if (/Bound - Audiobook Player/i.test(a.name)) assert.ok(!tagsData.appTags[a.id].includes('video-edit'), `Bound Audiobook Player must NOT have video-edit`);
  if (/Kingdom Rush 6: Genesis TD/i.test(a.name)) assert.ok(!tagsData.appTags[a.id].includes('game-classic'), `Kingdom Rush 6: Genesis TD must NOT have game-classic`);
}

console.log(`ALL TAG TESTS PASSED (${chartAppIds.length} apps, ${tagIds.length} tags, ${indexableTags.length} indexable, ${searchData.teardowns.length} teardowns, ${searchData.markets.length} markets)`);
