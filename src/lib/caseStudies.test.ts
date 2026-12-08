import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CASE_STUDIES } from '../data/seedCaseStudies';
import {
  CASE_BATCH_SIZE,
  computeCaseStudyMetrics,
  deduplicateCaseCandidates,
  filterCaseStudies,
  normalizeCaseStudyInput,
  parseRevenueUsd,
  slugifyCaseStudy,
} from './caseStudies';

test('SEED_CASE_STUDIES provides 10 richly formatted baseline cases', () => {
  assert.equal(CASE_BATCH_SIZE, 10);
  assert.equal(SEED_CASE_STUDIES.length, 10);
  for (const item of SEED_CASE_STUDIES) {
    assert.ok(item.slug.length > 4);
    assert.ok(item.markdownContent.length > 400);
    assert.ok(item.monthlyRevenueUsd > 0);
  }
});

test('parseRevenueUsd handles MRR, ARR, K, and M formats accurately', () => {
  assert.equal(parseRevenueUsd('$45K/mo'), 45000);
  assert.equal(parseRevenueUsd('$1.2M ARR'), 100000);
  assert.equal(parseRevenueUsd('$18,500 MRR'), 18500);
});

test('normalizeCaseStudyInput validates required fields and sanitizes URLs', () => {
  const normalized = normalizeCaseStudyInput({
    title: 'How Solo Builder Alex Turned NoteSnap Into $12K MRR',
    founderName: 'Alex Chen',
    founderHandle: 'alexchen',
    productName: 'NoteSnap',
    productUrl: 'javascript:alert(1)',
    platform: 'ios',
    category: 'Productivity',
    revenueLabel: '$12K MRR',
    markdownContent:
      '## 1. Origin\nAlex built NoteSnap in 3 weeks using SwiftUI and SQLite with zero cloud servers and launched on Hacker News for $12K MRR.',
    techStack: ['SwiftUI', 'SQLite'],
  });

  assert.equal(normalized.slug, slugifyCaseStudy('NoteSnap', 'Alex Chen'));
  assert.equal(normalized.founderHandle, '@alexchen');
  assert.equal(normalized.productUrl, ''); // unsafe javascript: URL stripped
  assert.equal(normalized.monthlyRevenueUsd, 12000);
  assert.equal(normalized.status, 'published');

  assert.throws(
    () =>
      normalizeCaseStudyInput({
        title: 'Short',
        founderName: 'Alex',
        productName: 'BadApp',
        markdownContent: 'too short',
      }),
    /at least/,
  );
});

test('deduplicateCaseCandidates prevents duplicate products across batches', () => {
  const candidates = [
    { productName: 'Dark Noise', founderName: 'Charlie Chapman' },
    { productName: 'FocusPulse', founderName: 'Maya Lin' },
    { productName: 'focuspulse', founderName: 'Maya Lin' },
  ];
  const unique = deduplicateCaseCandidates(SEED_CASE_STUDIES, candidates);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].productName, 'FocusPulse');
});

test('filterCaseStudies and computeCaseStudyMetrics compute accurate slices', () => {
  const androidCases = filterCaseStudies(SEED_CASE_STUDIES, {
    platform: 'android',
    sortBy: 'revenue',
  });
  assert.equal(androidCases.length, 2);
  assert.ok(androidCases[0].monthlyRevenueUsd >= androidCases[1].monthlyRevenueUsd);

  const metrics = computeCaseStudyMetrics(SEED_CASE_STUDIES);
  assert.equal(metrics.totalCases, 10);
  assert.ok(metrics.combinedMonthlyRevenueUsd > 500_000);
  assert.ok(metrics.soloFounderPct >= 70);
});
