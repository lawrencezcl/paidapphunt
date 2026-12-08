import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Clock,
  Command,
  Globe2,
  Moon,
  Radio,
  RefreshCw,
  Sparkles,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CatalogTotals } from '../lib/api';
import type { Locale } from '../lib/i18n';
import type {
  IntelligenceDashboardData,
  IntelligenceScatterPoint,
} from '../lib/intelligence';
import { COUNTRY_META } from '../lib/radar';
import { computeRemainingMs, formatCountdown } from '../lib/scheduler';
import type {
  CountryCode,
  ScannerStatusResponse,
  ScanSignalItem,
} from '../types/radar';
import { AppIcon } from './AppIcon';

interface CommandStationDeckProps {
  locale: Locale;
  darkMode: boolean;
  activeCountry: CountryCode;
  catalogTotals: CatalogTotals;
  intelligence: IntelligenceDashboardData | null;
  scannerStatus: ScannerStatusResponse | null;
  scanningNow: boolean;
  onSelectCountry: (country: CountryCode) => void;
  onTriggerScan: () => void;
  onOpenTeardown: (slug: string) => void;
  onOpenInsights?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenAnalyze: (storeId?: string, country?: CountryCode) => void;
  onToggleLocale: () => void;
  onToggleDarkMode: () => void;
}

function formatUsdCompact(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '$0';
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)}K`;
  return `$${Math.round(usd)}`;
}

function formatShortUtc(iso: string | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso.slice(0, 16).replace('T', ' ');
  const d = new Date(parsed);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi} UTC`;
}

export function CommandStationDeck({
  locale,
  darkMode,
  activeCountry,
  catalogTotals,
  intelligence,
  scannerStatus,
  scanningNow,
  onSelectCountry,
  onTriggerScan,
  onOpenTeardown,
  onOpenInsights,
  onOpenCommandPalette,
  onOpenAnalyze,
  onToggleLocale,
  onToggleDarkMode,
}: CommandStationDeckProps) {
  const isZh = locale === 'zh';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [signalTab, setSignalTab] = useState<'all' | 'new' | 'movers'>('all');
  const [hoveredPoint, setHoveredPoint] = useState<IntelligenceScatterPoint | null>(
    null,
  );

  // Live 1-second countdown ticker to the next 4-hour UTC scan boundary
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const countdownLabel = useMemo(() => {
    if (!scannerStatus?.nextScanAt) return '04:00:00';
    return formatCountdown(computeRemainingMs(scannerStatus.nextScanAt, nowMs));
  }, [scannerStatus?.nextScanAt, nowMs]);

  const isCurrentlyScanning = scanningNow || Boolean(scannerStatus?.isScanning);

  const filteredSignals = useMemo<ScanSignalItem[]>(() => {
    const all = scannerStatus?.latestSignals ?? [];
    if (signalTab === 'new') {
      const onlyNew = all.filter((s) => s.kind === 'new_entry');
      return onlyNew.length > 0 ? onlyNew : all.slice(0, 6);
    }
    if (signalTab === 'movers') {
      const movers = all.filter(
        (s) => s.kind === 'rank_surge' || s.kind === 'price_shift' || s.rankDelta > 0,
      );
      return movers.length > 0 ? movers : all.slice(0, 6);
    }
    return all;
  }, [scannerStatus?.latestSignals, signalTab]);

  // Stratified representative sample across the full catalog so all 4 quadrants are visually clear
  const quadrantPoints = useMemo(() => {
    const pts = intelligence?.scatterPoints ?? [];
    if (!pts.length) return [];
    const sorted = [...pts].sort(
      (a, b) => b.hijackScore - a.hijackScore || b.monthlyMidUsd - a.monthlyMidUsd,
    );
    const topSlice = sorted.slice(0, 42);
    const step = Math.max(1, Math.floor((sorted.length - 42) / 46));
    const tailSlice: IntelligenceScatterPoint[] = [];
    for (let i = 42; i < sorted.length && tailSlice.length < 46; i += step) {
      tailSlice.push(sorted[i]);
    }
    return [...topSlice, ...tailSlice];
  }, [intelligence]);

  const activePoint = hoveredPoint ?? quadrantPoints[0] ?? null;

  const kpis = intelligence?.kpis;
  const markets = intelligence?.markets ?? [];
  const latestRun = scannerStatus?.latestRun ?? null;

  return (
    <section
      aria-label="PaidAppHunt Pro Intelligence Command Station"
      className="space-y-4"
    >
      {/* Zone A: Executive Command Bar + 4-Hour Automated Scanner Telemetry */}
      <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-col gap-3.5 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="text-base font-extrabold tracking-tight text-slate-950 sm:text-lg dark:text-white">
                {isZh
                  ? 'PaidAppHunt 付费 APP 情报大屏指挥站'
                  : 'PaidAppHunt Intelligence Station'}
              </h1>
              <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                PRO
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {catalogTotals.ios} iOS + {catalogTotals.android} AOS
              </span>{' '}
              · 6 High-ARPU Markets (US/JP/GB/DE/HK/TW) ·{' '}
              {isZh
                ? '后台每 4 小时自动扫描并同步主站情报'
                : 'Automated 4h background market sweep (00/04/08/12/16/20 UTC)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* 4-Hour Live Countdown Readout */}
            <div
              data-testid="scanner-countdown-strip"
              className="inline-flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700/80 dark:bg-slate-950/70"
            >
              <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {isZh ? '下次 4h 扫描' : 'Next 4h scan'}
                </span>
                <span
                  data-testid="scanner-countdown-value"
                  className="font-mono font-bold tabular-nums text-slate-950 dark:text-white"
                >
                  {scannerStatus?.autoScanEnabled === false
                    ? isZh
                      ? '已暂停'
                      : 'PAUSED'
                    : countdownLabel}
                </span>
                <span className="hidden text-slate-300 sm:inline dark:text-slate-700">·</span>
                <span
                  data-testid="scanner-last-scan"
                  className="hidden font-mono text-[11px] tabular-nums text-slate-500 sm:inline dark:text-slate-400"
                >
                  {isZh ? '上次' : 'Last'} {formatShortUtc(scannerStatus?.lastScanAt)}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-testid="trigger-6market-scan-btn"
              onClick={onTriggerScan}
              disabled={isCurrentlyScanning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-blue-600 dark:text-blue-400 ${
                  isCurrentlyScanning ? 'animate-spin' : ''
                }`}
              />
              {isCurrentlyScanning
                ? isZh
                  ? '正在扫描 6 国市场...'
                  : 'Scanning 6 Markets...'
                : isZh
                  ? '立即全网扫描'
                  : 'Scan 6 Markets'}
            </button>

            {onOpenInsights && (
              <button
                type="button"
                onClick={onOpenInsights}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <BarChart3 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                {isZh ? '全屏大屏' : 'Big Screen'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenAnalyze('', activeCountry)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isZh ? 'AI 深度拆解' : 'Analyze App'}
            </button>

            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Open Command Palette"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Command className="h-3.5 w-3.5 text-slate-400" />
                <span>⌘K</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLocale}
              aria-label="Toggle language between English and Chinese"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {locale === 'en' ? '中文' : 'EN'}
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Zone B: 4-KPI Live Market Intelligence Strip */}
      <div
        aria-label="Executive market metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 shadow-xs lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-800"
      >
        <div className="bg-white px-4 py-3.5 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isZh ? '月度付费营收盘子 (估算)' : 'Modeled Monthly Gross Pool'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {kpis ? formatUsdCompact(kpis.totalMonthlyMidUsd) : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            iOS {kpis ? formatUsdCompact(kpis.iosMonthlyMidUsd) : '—'} · AOS{' '}
            {kpis ? formatUsdCompact(kpis.androidMonthlyMidUsd) : '—'}
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isZh ? '黄金切入 / 僵尸收割标的' : 'Prime & Zombie Hijack Targets'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {kpis ? kpis.primeAndZombieCount.toLocaleString() : '—'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {kpis ? `${kpis.primeAndZombiePct}% of catalog · ${kpis.easySoloPct}% easy solo` : 'Computing...'}
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isZh ? '买断客单价中位数 & 零后端占比' : 'Median Ticket & $0-Server Share'}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {kpis ? `$${kpis.medianPriceUsd.toFixed(2)}` : '—'}
            </span>
            <span className="font-mono text-xs font-semibold whitespace-nowrap text-blue-700 dark:text-blue-400">
              {kpis ? `${kpis.localOnlyPct}% local` : ''}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            iOS ${kpis ? kpis.iosMedianPriceUsd.toFixed(2) : '—'} · AOS $
            {kpis ? kpis.androidMedianPriceUsd.toFixed(2) : '—'} · Avg{' '}
            {kpis ? `${kpis.avgMvpWeeks}w MVP` : '—'}
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 dark:bg-slate-900">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isZh ? '4 小时情报扫描引擎' : '4-Hour Auto-Scan Telemetry'}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {scannerStatus
                ? `${scannerStatus.totalCompletedRuns} ${scannerStatus.totalCompletedRuns === 1 ? 'run' : 'runs'}`
                : '—'}
            </span>
            <span className="font-mono text-[11px] font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-400">
              {scannerStatus?.autoScanEnabled === false ? 'PAUSED' : '0 */4 * * *'}
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {latestRun
              ? `${latestRun.marketsScanned.length}/6 mkts · +${latestRun.newEntriesCount} new · ${latestRun.rankMoversCount} movers`
              : '6 storefronts armed'}
          </p>
        </div>
      </div>

      {/* Zone C: 12-Col Executive Big-Screen Split (6-Market Matrix + Quadrant | Latest 4h Signal Stream) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 7 Cols: 6-Market Quick-Switch Pulse + Interactive Opportunity Quadrant */}
        <div className="flex flex-col gap-4 xl:col-span-7">
          {/* 6-Market Storefront Quick-Switch Strip (Synced with Radar Leaderboard below) */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  {isZh
                    ? '6 国高客单市场脉冲（点击切换下方实时榜单）'
                    : '6 High-ARPU Storefront Pulse (Click to Focus Radar Below)'}
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Active: {COUNTRY_META[activeCountry].code}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {markets.map((m) => {
                const selected = m.country === activeCountry;
                return (
                  <button
                    key={m.country}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onSelectCountry(m.country)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200/90 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-xs font-bold text-slate-950 dark:text-white">
                        {m.code}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        ${m.avgPriceUsd.toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatUsdCompact(m.totalMonthlyMidUsd)}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {m.openGapCount}{' '}
                      {isZh ? '套利缺口' : m.openGapCount === 1 ? 'gap' : 'gaps'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Opportunity Quadrant Mini-Big-Screen */}
          <div className="flex-1 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  {isZh
                    ? '独立开发者机会象限（构建难度 vs 掘金指数）'
                    : 'Indie Hijack Opportunity Quadrant (Build Difficulty vs. Hijack Score)'}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {activePoint ? (
                    <span>
                      <strong className="text-slate-900 dark:text-white">
                        {activePoint.name}
                      </strong>{' '}
                      · {activePoint.platform === 'ios' ? 'iOS' : 'AOS'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {activePoint.formattedPrice} · Diff {activePoint.soloBuildDifficulty}/10 ·
                        Hijack {activePoint.hijackScore}/100 · {activePoint.monthlyRangeLabel}
                      </span>
                    </span>
                  ) : isZh ? (
                    '悬停节点预览指标，点击直接打开深度拆解'
                  ) : (
                    'Hover any node to inspect metrics; click to open forensic teardown.'
                  )}
                </p>
              </div>
              {onOpenInsights && (
                <button
                  type="button"
                  onClick={onOpenInsights}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                >
                  {isZh ? '打开完整大屏' : 'Open Full Analytics'}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="relative w-full overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
              <svg
                viewBox="0 0 640 220"
                className="h-[205px] w-full select-none"
                role="img"
                aria-label="Opportunity scatter quadrant plotting solo build difficulty against hijack score"
              >
                {/* Solo Sweet Spot Zone (Difficulty <= 4.5, Hijack >= 68) */}
                <rect
                  x="44"
                  y="14"
                  width="245"
                  height="88"
                  rx="4"
                  className="fill-emerald-500/10 stroke-emerald-500/30"
                  strokeDasharray="4 4"
                />

                {/* Grid hairlines */}
                {[52, 102, 152, 192].map((y) => (
                  <line
                    key={y}
                    x1="44"
                    y1={y}
                    x2="624"
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                ))}
                {[44, 189, 334, 479, 624].map((x) => (
                  <line
                    key={x}
                    x1={x}
                    y1="14"
                    x2={x}
                    y2="192"
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                ))}

                {/* Axis labels */}
                <text
                  x="46"
                  y="210"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  Diff 1 (Easy)
                </text>
                <text
                  x="306"
                  y="210"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  Diff 5
                </text>
                <text
                  x="568"
                  y="210"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  Diff 10
                </text>
                <text
                  x="8"
                  y="24"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  100
                </text>
                <text
                  x="14"
                  y="105"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  65
                </text>
                <text
                  x="14"
                  y="192"
                  className="fill-slate-400 font-mono text-[10px]"
                >
                  30
                </text>

                {/* Plotted App Nodes */}
                {quadrantPoints.map((pt, idx) => {
                  // Deterministic tiny jitter so identical difficulty integers don't stack invisibly
                  const jitter = ((idx % 7) - 3) * 6;
                  const x = Math.min(
                    614,
                    Math.max(52, 44 + ((pt.soloBuildDifficulty - 1) / 9) * 568 + jitter),
                  );
                  const clampedScore = Math.min(100, Math.max(30, pt.hijackScore));
                  const y = 192 - ((clampedScore - 30) / 70) * 162;
                  const r = Math.min(
                    8.5,
                    Math.max(3.8, 3.6 + Math.log10(Math.max(1000, pt.monthlyMidUsd)) * 1.05),
                  );
                  const isActive = activePoint?.appId === pt.appId;
                  const fillClass =
                    pt.platform === 'ios'
                      ? isActive
                        ? 'fill-blue-600 dark:fill-blue-400'
                        : 'fill-blue-600/75 dark:fill-blue-400/75'
                      : isActive
                        ? 'fill-emerald-600 dark:fill-emerald-400'
                        : 'fill-emerald-600/75 dark:fill-emerald-400/75';
                  return (
                    <circle
                      key={pt.appId}
                      cx={x}
                      cy={y}
                      r={isActive ? r + 2 : r}
                      className={`${fillClass} cursor-pointer transition-all stroke-white dark:stroke-slate-950`}
                      strokeWidth={isActive ? 2 : 1}
                      onMouseEnter={() => setHoveredPoint(pt)}
                      onClick={() => onOpenTeardown(pt.slug)}
                    >
                      <title>
                        {pt.name} ({pt.formattedPrice}) · Diff {pt.soloBuildDifficulty}/10 ·
                        Hijack {pt.hijackScore}
                      </title>
                    </circle>
                  );
                })}

                {/* Sweet-Spot label badge rendered above dots with crisp background */}
                <rect
                  x="48"
                  y="16"
                  width="172"
                  height="16"
                  rx="3"
                  className="fill-white/90 dark:fill-slate-950/90 stroke-emerald-500/40"
                  strokeWidth="0.75"
                />
                <text
                  x="54"
                  y="27"
                  className="fill-emerald-700 dark:fill-emerald-400 font-mono text-[9.5px] font-semibold"
                >
                  SOLO SWEET SPOT (Diff ≤ 4)
                </text>
              </svg>

              <div className="flex items-center justify-between border-t border-slate-200/80 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                    iOS App Store
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    Android (Google Play)
                  </span>
                </div>
                {activePoint && (
                  <button
                    type="button"
                    onClick={() => onOpenTeardown(activePoint.slug)}
                    className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-200 dark:hover:text-blue-400"
                  >
                    {isZh ? '查看拆解' : 'Inspect'} {activePoint.name.slice(0, 18)}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 Cols: Latest 4-Hour Automated Market Intelligence Delta Feed */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
                  {isZh ? '最新 4 小时扫描情报流' : 'Latest 4-Hour Intelligence Feed'}
                </h2>
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {isZh ? '自动更新于' : 'Synced'}{' '}
                  {formatShortUtc(scannerStatus?.lastScanAt)}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 p-0.5 text-[11px] font-semibold dark:bg-slate-950">
              {(
                [
                  { id: 'all', label: isZh ? '全部' : 'All' },
                  { id: 'new', label: isZh ? '新上榜' : 'New' },
                  { id: 'movers', label: isZh ? '飙升' : 'Movers' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSignalTab(tab.id)}
                  className={`rounded px-2 py-1 transition-colors ${
                    signalTab === tab.id
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            data-testid="latest-4h-signals-feed"
            className="divide-y divide-slate-100 overflow-y-auto max-h-[372px] flex-1 dark:divide-slate-800/80"
          >
            {filteredSignals.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                <TrendingUp className="h-5 w-5 text-slate-400 mb-2" />
                {isZh
                  ? '等待首次 4 小时扫描情报入库...'
                  : 'Waiting for the next 4-hour market sweep...'}
              </div>
            ) : (
              filteredSignals.slice(0, 10).map((sig) => {
                const badgeText =
                  sig.kind === 'new_entry'
                    ? 'NEW'
                    : sig.kind === 'rank_surge' && sig.rankDelta > 0
                      ? `+${sig.rankDelta}`
                      : sig.kind === 'price_shift'
                        ? 'PRICE'
                        : `#${sig.rank}`;
                const badgeTone =
                  sig.kind === 'new_entry'
                    ? 'text-blue-700 dark:text-blue-400'
                    : sig.kind === 'rank_surge'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-700 dark:text-slate-300';

                return (
                  <button
                    key={sig.id}
                    type="button"
                    onClick={() => onOpenTeardown(sig.slug)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  >
                    <AppIcon
                      name={sig.appName}
                      iconUrl={sig.iconUrl}
                      accent={sig.iconAccent}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-950 dark:text-white">
                          {sig.appName}
                        </span>
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${badgeTone}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {sig.headline}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {sig.formattedPrice}
                      </div>
                      <div className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                        {COUNTRY_META[sig.country]?.code ?? sig.country.toUpperCase()} · Diff{' '}
                        {sig.soloBuildDifficulty}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
            <span className="truncate font-mono">
              {latestRun
                ? `${latestRun.trigger.toUpperCase()} · ${latestRun.appsRefreshed} rows · ${(latestRun.durationMs / 1000).toFixed(1)}s`
                : 'Cron 0 */4 * * * active'}
            </span>
            <span className="font-mono shrink-0 text-slate-600 dark:text-slate-300">
              {isZh ? '每 4h 自动刷新主站' : 'Auto-syncs every 4h'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
