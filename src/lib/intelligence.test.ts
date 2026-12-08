import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL_CATALOG } from '../data/catalogLoader';
import {
  buildIntelligenceDashboard,
  exportIntelligenceCsv,
} from './intelligence';

test('buildIntelligenceDashboard aggregates all 1,000 iOS + Android apps accurately', () => {
  const data = buildIntelligenceDashboard(FULL_CATALOG.apps, FULL_CATALOG.rankings);

  assert.equal(data.kpis.totalApps, 1000);
  assert.equal(data.kpis.iosCount, 500);
  assert.equal(data.kpis.androidCount, 500);
  assert.ok(data.kpis.totalMonthlyMidUsd > 0);
  assert.ok(data.kpis.medianPriceUsd > 0 && data.kpis.medianPriceUsd < 25);
  assert.ok(data.kpis.localOnlyPct > 0 && data.kpis.localOnlyPct <= 100);

  assert.equal(data.markets.length, 6);
  assert.equal(data.priceTiers.length, 5);
  const tierTotal = data.priceTiers.reduce((acc, t) => acc + t.totalCount, 0);
  assert.equal(tierTotal, 1000);

  assert.ok(data.categories.length >= 6);
  assert.ok(data.subNiches.length >= 8);
  assert.ok(data.scatterPoints.length > 0 && data.scatterPoints.length <= 160);
  assert.ok(data.zombieTargets.length > 0);
  assert.ok(data.arbitrageLeaders.length > 0);
});

test('buildIntelligenceDashboard filters cleanly by platform and genre', () => {
  const aosOnly = buildIntelligenceDashboard(
    FULL_CATALOG.apps,
    FULL_CATALOG.rankings,
    { platform: 'android' },
  );
  assert.equal(aosOnly.kpis.totalApps, 500);
  assert.equal(aosOnly.kpis.iosCount, 0);
  assert.equal(aosOnly.kpis.androidCount, 500);
  assert.ok(aosOnly.scatterPoints.every((p) => p.platform === 'android'));

  const firstGenre = aosOnly.categories[0].genre;
  const byGenre = buildIntelligenceDashboard(
    FULL_CATALOG.apps,
    FULL_CATALOG.rankings,
    { platform: 'android', genre: firstGenre },
  );
  assert.ok(byGenre.kpis.totalApps > 0);
  assert.ok(byGenre.scatterPoints.every((p) => p.primaryGenre === firstGenre));
});

test('exportIntelligenceCsv escapes quotes and neutralizes spreadsheet formula injection', () => {
  const data = buildIntelligenceDashboard(
    FULL_CATALOG.apps.slice(0, 5),
    FULL_CATALOG.rankings,
  );
  const injected = [
    {
      ...data.scatterPoints[0],
      name: '=HYPERLINK("http://evil.example","Click")',
      developer: 'Acme, "Indie" Labs',
    },
  ];
  const csv = exportIntelligenceCsv(injected);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].startsWith(`"'=HYPERLINK`));
  assert.ok(lines[1].includes(`"Acme, ""Indie"" Labs"`));
});
