import {
  ArrowUpRight,
  BarChart3,
  Command,
  Crosshair,
  Download,
  Globe2,
  Layers,
  RefreshCw,
  Skull,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import {
  exportIntelligenceCsv,
  type IntelligenceDashboardData,
  type IntelligenceScatterPoint,
} from '../lib/intelligence';
import { ALLOWED_COUNTRIES, COUNTRY_META } from '../lib/radar';
import type { CountryCode, PlatformFilter } from '../types/radar';
import { AppIcon } from './AppIcon';

interface IntelligenceDashboardViewProps {
  locale: Locale;
  onOpenTeardown: (slug: string) => void;
  onOpenCommandPalette: () => void;
  onBackToRadar: () => void;
}

function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000).toLocaleString()}k`;
  return `$${Math.round(amount).toLocaleString()}`;
}

const VERDICT_COLORS: Record<
  IntelligenceScatterPoint['verdictCode'],
  { fill: string; stroke: string; labelEn: string; labelZh: string }
> = {
  PRIME_HIJACK: {
    fill: '#059669',
    stroke: '#047857',
    labelEn: 'Prime Hijack',
    labelZh: '黄金截胡',
  },
  ZOMBIE_GOLDMINE: {
    fill: '#d97706',
    stroke: '#b45309',
    labelEn: 'Zombie Goldmine',
    labelZh: '僵尸印钞机',
  },
  NICHE_WEDGE: {
    fill: '#2563eb',
    stroke: '#1d4ed8',
    labelEn: 'Niche Wedge',
    labelZh: '细分切入',
  },
  CRAFT_FORTRESS: {
    fill: '#64748b',
    stroke: '#475569',
    labelEn: 'Craft Fortress',
    labelZh: '工艺壁垒',
  },
};

export function IntelligenceDashboardView({
  locale,
  onOpenTeardown,
  onOpenCommandPalette,
  onBackToRadar,
}: IntelligenceDashboardViewProps) {
  const t = COPY[locale];
  const isZh = locale === 'zh';

  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [country, setCountry] = useState<CountryCode | 'all'>('all');
  const [genre, setGenre] = useState<string>('all');
  const [yAxisMode, setYAxisMode] = useState<'hijack' | 'revenue'>('revenue');
  const [data, setData] = useState<IntelligenceDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<IntelligenceScatterPoint | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<IntelligenceScatterPoint | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getIntelligence({ platform, country, genre })
      .then((res) => {
        if (!active) return;
        setData(res);
        setSelectedPoint((prev) =>
          prev && res.scatterPoints.some((p) => p.appId === prev.appId)
            ? prev
            : res.scatterPoints[0] ?? null,
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load market intelligence.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [platform, country, genre]);

  const activePoint = hoveredPoint ?? selectedPoint ?? data?.scatterPoints[0] ?? null;

  const handleExportCsv = () => {
    if (!data) return;
    const csv = exportIntelligenceCsv(data.scatterPoints);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `paidapphunt-intelligence-${platform}-${country}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Precompute SVG scatter coordinates (viewBox 640x340)
  const scatterPlot = useMemo(() => {
    if (!data) return { points: [], maxRevLog: 1 };
    const padL = 52;
    const padR = 20;
    const padT = 22;
    const padB = 40;
    const width = 640 - padL - padR;
    const height = 340 - padT - padB;
    const maxRev = Math.max(
      10_000,
      ...data.scatterPoints.map((p) => p.monthlyMidUsd),
    );
    const minRevLog = Math.log10(1_000);
    const maxRevLog = Math.log10(maxRev * 1.15);

    const points = data.scatterPoints.map((pt, idx) => {
      // Deterministic tiny jitter so same difficulty doesn't stack on one pixel
      const jitterX = (((idx * 37) % 19) - 9) * 0.032;
      const jitterY = (((idx * 53) % 17) - 8) * 0.008;
      const clampedDiff = Math.min(10, Math.max(1, pt.soloBuildDifficulty + jitterX));
      const x = padL + ((clampedDiff - 1) / 9) * width;

      let yNorm = 0.5;
      if (yAxisMode === 'hijack') {
        yNorm = Math.min(0.98, Math.max(0.03, (pt.hijackScore - 20) / 80 + jitterY));
      } else {
        const revLog = Math.log10(Math.max(1_000, pt.monthlyMidUsd));
        yNorm = Math.min(
          0.98,
          Math.max(0.03, (revLog - minRevLog) / (maxRevLog - minRevLog) + jitterY),
        );
      }
      const y = padT + (1 - yNorm) * height;
      const r = Math.min(11.5, Math.max(4, Math.log10(Math.max(10, pt.ratingCount)) * 1.95));
      return { pt, x, y, r };
    });

    // Sweet Spot zone: Difficulty 1..4.5, Hijack >= 65 (or top 50% revenue)
    const sweetX1 = padL;
    const sweetX2 = padL + ((4.5 - 1) / 9) * width;
    const sweetY1 = padT;
    const sweetY2 =
      yAxisMode === 'hijack'
        ? padT + (1 - (65 - 20) / 80) * height
        : padT + 0.52 * height;

    return {
      points,
      padL,
      padR,
      padT,
      padB,
      width,
      height,
      sweetRect: {
        x: sweetX1,
        y: sweetY1,
        w: sweetX2 - sweetX1,
        h: sweetY2 - sweetY1,
      },
      maxRevLog,
    };
  }, [data, yAxisMode]);

  const maxCategoryRev = useMemo(
    () => Math.max(1, ...(data?.categories.map((c) => c.totalMonthlyMidUsd) ?? [1])),
    [data],
  );

  const maxTierCount = useMemo(
    () =>
      Math.max(
        1,
        ...(data?.priceTiers.flatMap((b) => [b.iosCount, b.androidCount]) ?? [1]),
      ),
    [data],
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Executive Header & Global Filter Control Strip */}
      <section className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-blue-600 uppercase dark:text-blue-400">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>
                {isZh
                  ? 'PaidAppHunt 市场情报驾驶舱 · 1,000 款 iOS & Android 付费应用全景评估'
                  : 'PaidAppHunt Market Intelligence Big Screen · 1,000 Paid iOS & Android Apps'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
              {isZh ? '全球付费 App 商业大屏与机会评估矩阵' : 'Global Paid-App Intelligence & Opportunity Matrix'}
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
              {isZh
                ? '聚合 6 大高 ARPU 市场实时榜单、估算月流水、价格带分布、僵尸印钞机雷达与跨区套利缺口。点击任意气泡、赛道或市场即可下钻查看深度拆解。'
                : 'Real-time cross-store analytics across 6 high-ARPU markets: modeled monthly gross, solo build difficulty vs. hijack score quadrant, price-tier curves, stale cash cows, and localization gaps.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Command className="h-3.5 w-3.5 text-slate-400" />
              <span>{isZh ? '极速搜索 1,000 App' : 'Quick Jump'}</span>
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isZh ? '导出 CSV 情报' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              onClick={onBackToRadar}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>{t.backToRadar}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Interactive Cross-Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-2">
            {/* Platform segmented control */}
            <div
              role="group"
              aria-label="Platform filter"
              className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950"
            >
              {(
                [
                  { id: 'all', label: isZh ? '全部平台 (1,000)' : 'All Platforms' },
                  { id: 'ios', label: 'iOS App Store' },
                  { id: 'android', label: 'Android (AOS)' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlatform(item.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    platform === item.id
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Market selector */}
            <select
              aria-label="Market filter"
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryCode | 'all')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">{isZh ? '全部 6 大高 ARPU 市场' : 'All 6 High-ARPU Markets'}</option>
              {ALLOWED_COUNTRIES.map((code) => (
                <option key={code} value={code}>
                  {COUNTRY_META[code].code} · {isZh ? COUNTRY_META[code].nameZh : COUNTRY_META[code].nameEn} (
                  {COUNTRY_META[code].currency})
                </option>
              ))}
            </select>

            {/* Category selector */}
            <select
              aria-label="Category filter"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">{t.allCategories}</option>
              {(data?.availableGenres ?? []).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            {(platform !== 'all' || country !== 'all' || genre !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setPlatform('all');
                  setCountry('all');
                  setGenre('all');
                }}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {t.resetFilters}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            {loading ? (
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                {isZh ? '聚合计算中...' : 'Computing telemetry...'}
              </span>
            ) : data ? (
              <span className="font-mono tabular-nums">
                {isZh ? '当前样本' : 'Cohort'}: {data.kpis.totalApps.toLocaleString()}{' '}
                {isZh ? '款应用' : 'apps'} · iOS {data.kpis.iosCount} / AOS {data.kpis.androidCount}
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      )}

      {data && (
        <div className="mt-6 space-y-6">
          {/* 5-KPI Executive Metric Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {/* KPI 1: Modeled Monthly Gross */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{isZh ? '估算月总流水池' : 'Modeled Monthly Gross'}</span>
                <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                {formatCompactUsd(data.kpis.totalMonthlyMidUsd)}
                <span className="ml-1 text-xs font-normal text-slate-500">/mo</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums dark:text-slate-400">
                <span>iOS {formatCompactUsd(data.kpis.iosMonthlyMidUsd)}</span>
                <span>AOS {formatCompactUsd(data.kpis.androidMonthlyMidUsd)}</span>
              </div>
              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="bg-blue-600 dark:bg-blue-500"
                  style={{
                    width: `${
                      data.kpis.totalMonthlyMidUsd > 0
                        ? Math.round((data.kpis.iosMonthlyMidUsd / data.kpis.totalMonthlyMidUsd) * 100)
                        : 50
                    }%`,
                  }}
                />
                <div className="flex-1 bg-emerald-500" />
              </div>
            </div>

            {/* KPI 2: Prime Hijack & Zombie Goldmines */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{isZh ? '高胜率截胡 / 僵尸金矿' : 'Prime & Zombie Targets'}</span>
                <Crosshair className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                {data.kpis.primeAndZombieCount.toLocaleString()}
                <span className="ml-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {data.kpis.primeAndZombiePct}%
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {isZh
                  ? '低复杂度 + 强付费验证 + 差评脆弱度高'
                  : 'Low build friction + verified revenue + review fragility'}
              </p>
            </div>

            {/* KPI 3: Median Upfront Ticket */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{isZh ? '买断价格中位数' : 'Median Upfront Ticket'}</span>
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                ${data.kpis.medianPriceUsd.toFixed(2)}
              </div>
              <p className="mt-2 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                iOS ${data.kpis.iosMedianPriceUsd.toFixed(2)} · AOS $
                {data.kpis.androidMedianPriceUsd.toFixed(2)}
              </p>
            </div>

            {/* KPI 4: Local-Only Zero-Server Share */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{isZh ? '纯本地 $0 服务器占比' : '$0-Server Local-Only'}</span>
                <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                {data.kpis.localOnlyPct}%
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {isZh
                  ? '端侧 SQLite / CoreData，无持续云成本'
                  : 'On-device SQLite/SwiftData · ~85% net margin'}
              </p>
            </div>

            {/* KPI 5: Solo MVP Speed */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{isZh ? '个人 MVP 平均工期' : 'Avg Solo MVP Cycle'}</span>
                <Globe2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
                {data.kpis.avgMvpWeeks}
                <span className="ml-1 text-xs font-normal text-slate-500">
                  {isZh ? '周' : 'wks'}
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {isZh ? '难度 ≤ 4 占比' : 'Difficulty ≤ 4'}: {data.kpis.easySoloPct}%
              </p>
            </div>
          </section>

          {/* Primary 2-Column Visual Analytics: Opportunity Quadrant + Category Revenue Leaderboard */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Opportunity Quadrant Scatter Matrix (7 cols) */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isZh
                      ? '独立开发机会四象限（复刻难度 vs 商业潜力）'
                      : 'Opportunity Quadrant Matrix (Difficulty vs. Potential)'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isZh
                      ? '左上绿色区域为「黄金截胡区」：个人 1–4 周可做且高需求。悬停查看指标，点击气泡直达拆解。'
                      : 'Top-left shaded zone = Solo Sweet Spot (≤ 4 difficulty + high score). Hover to inspect, click any bubble to open its teardown.'}
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setYAxisMode('hijack')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      yAxisMode === 'hijack'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {isZh ? 'Y 轴：截胡指数' : 'Y: Hijack Score'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setYAxisMode('revenue')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      yAxisMode === 'revenue'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {isZh ? 'Y 轴：估算月流水' : 'Y: Est. Monthly Gross'}
                  </button>
                </div>
              </div>

              {/* Legend */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                {(Object.keys(VERDICT_COLORS) as Array<keyof typeof VERDICT_COLORS>).map(
                  (code) => (
                    <span key={code} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: VERDICT_COLORS[code].fill }}
                      />
                      <span>{isZh ? VERDICT_COLORS[code].labelZh : VERDICT_COLORS[code].labelEn}</span>
                    </span>
                  ),
                )}
                <span className="ml-auto font-mono text-[11px] text-slate-400">
                  {isZh ? '气泡大小 = 评论体量' : 'Bubble size = Rating volume'}
                </span>
              </div>

              {/* Interactive SVG Scatter Plot */}
              <div className="mt-3 w-full overflow-x-auto">
                <svg
                  viewBox="0 0 640 340"
                  className="h-auto w-full min-w-[460px] select-none"
                  role="img"
                  aria-label="Opportunity Quadrant Scatter Plot"
                >
                  {/* Grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((tStep) => {
                    const y = scatterPlot.padT! + tStep * scatterPlot.height!;
                    return (
                      <line
                        key={`h-${tStep}`}
                        x1={scatterPlot.padL}
                        x2={640 - scatterPlot.padR!}
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {[1, 3, 5, 7, 9, 10].map((diff) => {
                    const x = scatterPlot.padL! + ((diff - 1) / 9) * scatterPlot.width!;
                    return (
                      <g key={`v-${diff}`}>
                        <line
                          x1={x}
                          x2={x}
                          y1={scatterPlot.padT}
                          y2={340 - scatterPlot.padB!}
                          stroke="currentColor"
                          className="text-slate-200/80 dark:text-slate-800/80"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={x}
                          y={340 - 16}
                          textAnchor="middle"
                          className="fill-slate-400 font-mono text-[10px]"
                        >
                          D{diff}
                        </text>
                      </g>
                    );
                  })}

                  {/* Sweet Spot Shaded Box */}
                  {scatterPlot.sweetRect && (
                    <g>
                      <rect
                        x={scatterPlot.sweetRect.x}
                        y={scatterPlot.sweetRect.y}
                        width={scatterPlot.sweetRect.w}
                        height={scatterPlot.sweetRect.h}
                        rx={8}
                        className="fill-emerald-500/8 stroke-emerald-500/35"
                        strokeWidth={1}
                        strokeDasharray="4 4"
                      />
                      <text
                        x={scatterPlot.sweetRect.x + 10}
                        y={scatterPlot.sweetRect.y + scatterPlot.sweetRect.h - 8}
                        className="fill-emerald-700 font-semibold text-[10px] dark:fill-emerald-400"
                      >
                        {isZh ? '黄金截胡甜点区 (难度 ≤ 4)' : 'SOLO SWEET SPOT (DIFF ≤ 4)'}
                      </text>
                    </g>
                  )}

                  {/* Y-axis ticks */}
                  {(yAxisMode === 'hijack'
                    ? [
                        { label: '100', frac: 0 },
                        { label: '80', frac: 0.25 },
                        { label: '60', frac: 0.5 },
                        { label: '40', frac: 0.75 },
                        { label: '20', frac: 1 },
                      ]
                    : [
                        { label: '$500k+', frac: 0 },
                        { label: '$100k', frac: 0.28 },
                        { label: '$25k', frac: 0.55 },
                        { label: '$5k', frac: 0.8 },
                        { label: '$1k', frac: 1 },
                      ]
                  ).map((tick) => (
                    <text
                      key={tick.label}
                      x={scatterPlot.padL! - 8}
                      y={scatterPlot.padT! + tick.frac * scatterPlot.height! + 3}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {tick.label}
                    </text>
                  ))}

                  {/* X-axis label */}
                  <text
                    x={scatterPlot.padL! + scatterPlot.width! / 2}
                    y={336}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-medium"
                  >
                    {isZh
                      ? '← 更易独立开发（复刻难度 1–10）更复杂 →'
                      : '← Easier Solo Build (Difficulty 1–10) Higher Complexity →'}
                  </text>

                  {/* Scatter Bubbles */}
                  {scatterPlot.points.map(({ pt, x, y, r }) => {
                    const palette = VERDICT_COLORS[pt.verdictCode];
                    const isActive = activePoint?.appId === pt.appId;
                    return (
                      <circle
                        key={pt.appId}
                        cx={x}
                        cy={y}
                        r={isActive ? r + 2.5 : r}
                        fill={palette.fill}
                        fillOpacity={isActive ? 0.95 : 0.68}
                        stroke={isActive ? '#0f172a' : palette.stroke}
                        strokeWidth={isActive ? 2 : 1}
                        className="cursor-pointer transition-all duration-150"
                        onMouseEnter={() => setHoveredPoint(pt)}
                        onMouseLeave={() => setHoveredPoint(null)}
                        onClick={() => {
                          setSelectedPoint(pt);
                          onOpenTeardown(pt.slug);
                        }}
                      >
                        <title>
                          {pt.name} ({pt.platform.toUpperCase()}) · {pt.formattedPrice} · Hijack{' '}
                          {pt.hijackScore}/100 · Diff {pt.soloBuildDifficulty}/10
                        </title>
                      </circle>
                    );
                  })}
                </svg>
              </div>

              {/* Active Bubble Inspector Strip */}
              {activePoint && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex min-w-0 items-center gap-3">
                    <AppIcon
                      iconUrl={activePoint.iconUrl}
                      name={activePoint.name}
                      accent={activePoint.iconAccent}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {activePoint.name}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 uppercase">
                          {activePoint.platform} · {activePoint.formattedPrice}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{activePoint.primaryGenre}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {isZh ? '截胡分' : 'Hijack'} {activePoint.hijackScore}/100
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {activePoint.monthlyRangeLabel}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {isZh ? `难度 ${activePoint.soloBuildDifficulty}/10` : `Diff ${activePoint.soloBuildDifficulty}/10`}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTeardown(activePoint.slug)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    <span>{t.readTeardown}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Category Revenue & Density Leaderboard (5 cols) */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isZh ? '品类营收与密度排行（Top 12）' : 'Category Revenue & Density (Top 12)'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isZh
                      ? '点击任意赛道即可联动筛选整个大屏数据'
                      : 'Click any category to cross-filter the entire dashboard'}
                  </p>
                </div>
                {genre !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setGenre('all')}
                    className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {isZh ? '清除赛道' : 'Clear'}
                  </button>
                )}
              </div>

              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1">
                {data.categories.slice(0, 12).map((cat) => {
                  const pct = Math.max(4, Math.round((cat.totalMonthlyMidUsd / maxCategoryRev) * 100));
                  const isSelected = genre === cat.genre;
                  return (
                    <button
                      key={cat.genre}
                      type="button"
                      onClick={() => setGenre(isSelected ? 'all' : cat.genre)}
                      className={`block w-full rounded-lg border p-2.5 text-left transition ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/70 dark:bg-blue-950/30'
                          : 'border-transparent bg-slate-50/70 hover:border-slate-200 hover:bg-slate-50 dark:bg-slate-950/40 dark:hover:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {cat.genre}
                        </span>
                        <span className="shrink-0 font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatCompactUsd(cat.totalMonthlyMidUsd)}/mo
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span>
                          {cat.appCount} apps · ${cat.avgPriceUsd.toFixed(2)} avg
                        </span>
                        <span>
                          {cat.localOnlyPct}% local · Score {cat.avgHijackScore}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3-Column Deep Market Structure: 6-Market Heatmap, Price Tier Curve, Sub-Niche Playbooks */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* 6-Market ARPU & Arbitrage Heatmap */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isZh ? '6 大高 ARPU 市场热力图' : '6-Market ARPU & Gap Heatmap'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isZh
                  ? '对比各区均价、应用覆盖与本地化空窗数量，点击即可聚焦该区域'
                  : 'Compare avg USD price, coverage, and open localization gaps across 6 storefronts'}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {data.markets.map((m) => {
                  const active = country === m.country;
                  return (
                    <button
                      key={m.country}
                      type="button"
                      onClick={() => setCountry(active ? 'all' : m.country)}
                      className={`rounded-lg border p-3 text-left transition ${
                        active
                          ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/35'
                          : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                          {m.code} · {isZh ? m.nameZh : m.nameEn}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{m.currency}</span>
                      </div>
                      <div className="mt-2 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-50">
                        {formatCompactUsd(m.totalMonthlyMidUsd)}
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        <span>{m.appCount} apps</span>
                        <span>${m.avgPriceUsd.toFixed(2)} avg</span>
                      </div>
                      <div className="mt-1.5 border-t border-slate-200/70 pt-1.5 text-[11px] text-amber-700 dark:border-slate-800 dark:text-amber-400">
                        {isZh
                          ? `${m.openGapCount} 个跨区空白缺口`
                          : `${m.openGapCount} open arbitrage gaps`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Price Tier Sweet-Spot Curve */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isZh ? '定价甜点带分布（iOS vs Android）' : 'Price-Tier Sweet-Spot Curve'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isZh
                  ? '对比双端买断定价档位的应用密度与平均截胡得分'
                  : 'Side-by-side iOS vs. Android app density and average hijack score by USD tier'}
              </p>

              <div className="mt-3 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" /> iOS
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" /> Android (AOS)
                </span>
              </div>

              <div className="mt-4 flex flex-1 flex-col justify-between gap-3">
                {data.priceTiers.map((tier) => {
                  const iosPct = Math.max(2, Math.round((tier.iosCount / maxTierCount) * 100));
                  const aosPct = Math.max(2, Math.round((tier.androidCount / maxTierCount) * 100));
                  return (
                    <div key={tier.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {tier.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {tier.totalCount} apps · Score {tier.avgHijackScore}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                              style={{ width: `${iosPct}%` }}
                            />
                          </div>
                          <span className="w-8 text-right font-mono text-[10px] text-slate-500 tabular-nums">
                            {tier.iosCount}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${aosPct}%` }}
                            />
                          </div>
                          <span className="w-8 text-right font-mono text-[10px] text-slate-500 tabular-nums">
                            {tier.androidCount}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sub-Niche Playbook Leaderboard */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isZh ? '细分赛道剧本排行榜' : 'Sub-Niche Playbook Leaderboard'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isZh
                  ? '按平均截胡评分与估算月流水排序，点击打开标杆拆解'
                  : 'Ranked by avg hijack score & gross pool — click to open flagship teardown'}
              </p>

              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {data.subNiches.slice(0, 8).map((niche, idx) => (
                  <button
                    key={niche.subNicheId}
                    type="button"
                    onClick={() => onOpenTeardown(niche.topAppSlug)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {niche.subNicheLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate pl-6 text-[11px] text-slate-500 dark:text-slate-400">
                        {niche.appCount} apps · ${niche.avgPriceUsd.toFixed(2)} avg · {niche.topAppName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {niche.avgHijackScore}/100
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatCompactUsd(niche.totalMonthlyMidUsd)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2-Column Actionable Intelligence Feeds: Zombie Cash Cows + Cross-Region Arbitrage */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Zombie Cash Cows & Stale Giants Radar */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skull className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isZh ? '僵尸印钞机 & 失修老巨头雷达' : 'Zombie Cash Cows & Stale Giants Radar'}
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {data.zombieTargets.length} {isZh ? '个高价值目标' : 'targets'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isZh
                  ? '长期未更新或评分存在明显断层、但仍在榜单稳定收钱的付费产品——独立开发者用现代原生 UI 截胡成功率最高。'
                  : 'Profitable paid apps with aging release cycles or rating cracks — highest conversion targets for modern SwiftUI/Compose replacements.'}
              </p>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.zombieTargets.slice(0, 8).map((item) => (
                  <button
                    key={item.appId}
                    type="button"
                    onClick={() => onOpenTeardown(item.slug)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <AppIcon
                        iconUrl={item.iconUrl}
                        name={item.name}
                        accent={item.iconAccent}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.platform.toUpperCase()} · {item.primaryGenre} ·{' '}
                          {item.monthsSinceUpdate > 0
                            ? isZh
                              ? `${item.monthsSinceUpdate} 个月未更新`
                              : `${item.monthsSinceUpdate}mo stale`
                            : isZh
                              ? `评分 ${item.averageRating.toFixed(1)}★`
                              : `${item.averageRating.toFixed(1)}★`}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.formattedPrice} · {item.monthlyRangeLabel}
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                        Hijack {item.hijackScore} · D{item.soloBuildDifficulty}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Cross-Region Arbitrage Leaders */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isZh ? '跨区本地化套利机会榜' : 'Cross-Region Arbitrage Leaders'}
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {data.arbitrageLeaders.length} {isZh ? '个套利信号' : 'signals'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isZh
                  ? '在美/日/英/德等高付费区已验证高转化、但在其他高 ARPU 市场出现排位空窗的付费应用。'
                  : 'High-converting paid winners dominating one storefront while leaving neighboring high-ARPU regions uncontested.'}
              </p>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {data.arbitrageLeaders.slice(0, 8).map((item) => (
                  <button
                    key={item.appId}
                    type="button"
                    onClick={() => onOpenTeardown(item.slug)}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <AppIcon
                        iconUrl={item.iconUrl}
                        name={item.name}
                        accent={item.iconAccent}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-blue-700 dark:text-blue-400">
                          {item.arbitrageSignal ||
                            `#${item.bestRank} in ${COUNTRY_META[item.bestCountry].code} · ${item.primaryGenre}`}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.formattedPrice} · #{item.bestRank} {COUNTRY_META[item.bestCountry].code}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.monthlyRangeLabel} · {item.estimatedMvpWeeks}w MVP
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
