import {
  ArrowRight,
  Clock,
  Cpu,
  ExternalLink,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type CaseStudiesListResponse } from '../lib/api';
import { CASE_CATEGORIES } from '../lib/caseStudies';
import type { Locale } from '../lib/i18n';
import { computeRemainingMs, formatCountdown } from '../lib/scheduler';
import type {
  CasePipelineStatusResponse,
  CaseStudyMonetization,
  CaseStudyPlatform,
  IndieCaseStudy,
} from '../types/radar';
import { PublishCaseModal } from './PublishCaseModal';

interface CaseStudiesViewProps {
  locale: Locale;
  onOpenCase: (slug: string) => void;
}

const PLATFORM_LABELS: Record<CaseStudyPlatform, string> = {
  ios: 'iOS / macOS',
  android: 'Android',
  cross_platform: 'iOS + Android',
  web_mobile: 'Web + Mobile',
};

const MONETIZATION_LABELS: Record<CaseStudyMonetization, { en: string; zh: string }> = {
  paid_upfront: { en: 'Paid Upfront', zh: '付费买断' },
  subscription: { en: 'Subscription', zh: '订阅制' },
  hybrid: { en: 'Hybrid', zh: '混合变现' },
  lifetime: { en: 'Lifetime', zh: '终身买断' },
};

function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000).toLocaleString()}K`;
  return `$${amount.toLocaleString()}`;
}

export function CaseStudiesView({ locale, onOpenCase }: CaseStudiesViewProps) {
  const isZh = locale === 'zh';

  const [data, setData] = useState<CaseStudiesListResponse | null>(null);
  const [pipeline, setPipeline] = useState<CasePipelineStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [batchRunning, setBatchRunning] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [category, setCategory] = useState<string>('all');
  const [platform, setPlatform] = useState<CaseStudyPlatform | 'all'>('all');
  const [monetization, setMonetization] = useState<CaseStudyMonetization | 'all'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'revenue' | 'views'>('newest');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [publishOpen, setPublishOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, pipeRes] = await Promise.all([
        api.listCaseStudies({
          category,
          platform,
          monetization,
          sortBy,
          q,
          page,
          limit: 18,
        }),
        api.getCasePipelineStatus(),
      ]);
      setData(listRes);
      setPipeline(pipeRes);
    } catch (err) {
      setBannerMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : isZh
              ? '加载个人开发案例失败。'
              : 'Failed to load indie developer case studies.',
      });
    } finally {
      setLoading(false);
    }
  }, [category, platform, monetization, sortBy, q, page, isZh]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunTenCaseBatch = async () => {
    if (batchRunning) return;
    setBatchRunning(true);
    setBannerMessage(null);
    try {
      const res = await api.triggerCaseBatch({ batchSize: 10, trigger: 'manual_batch' });
      setPipeline(res.status);
      setBannerMessage({
        kind: 'success',
        text: isZh
          ? `已完成搜索与思维链润色，新发布 ${res.published.length} 篇个人开发成功案例！`
          : `Search & Thinking-API batch finished: published ${res.published.length} new indie developer case studies.`,
      });
      setPage(1);
      await loadData();
    } catch (err) {
      setBannerMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : isZh
              ? '10 篇批量搜索撰写任务失败。'
              : '10-case AI search & write batch failed.',
      });
      api
        .getCasePipelineStatus()
        .then(setPipeline)
        .catch(() => {});
    } finally {
      setBatchRunning(false);
    }
  };

  const cases = data?.cases ?? [];
  const metrics = data?.metrics;
  const featuredCase: IndieCaseStudy | null =
    page === 1 && !q.trim() && category === 'all' && platform === 'all' && monetization === 'all'
      ? cases[0] ?? null
      : null;
  const gridCases = featuredCase ? cases.slice(1) : cases;

  const nextBatchCountdown = pipeline?.nextBatchAt
    ? formatCountdown(computeRemainingMs(pipeline.nextBatchAt, nowMs))
    : '04:00:00';

  return (
    <div className="mx-auto w-full max-w-[1520px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Pro Editorial Command Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {isZh ? 'INDIE CASES · 个人开发成功案例' : 'INDIE CASES · SOLO BUILDER PLAYBOOKS'}
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {pipeline?.cronExpression || '0 */4 * * *'} ({pipeline?.batchSize ?? 10}{' '}
                {isZh ? '篇/4h' : 'cases / 4h'})
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Cpu className="h-3.5 w-3.5 text-slate-400" />
                Thinking HIGH + Search API
              </span>
            </div>

            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
              {isZh
                ? '全球个人开发者成功案例库'
                : 'Successful Indie Developer Case Studies'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {isZh
                ? '系统每 4 小时自动调用搜索 API 挖掘全球真实盈利的独立开发者案例，经思维链 API（Thinking HIGH）深度润色与商业拆解，每次批量撰写 10 篇长文并自动上传至本栏目。'
                : 'Automated every 4 hours: live web search discovers 10 verified profitable solo-founder stories, our Chain-of-Thought Thinking API polishes each into a deep unit-economics playbook, and publishes directly here.'}
            </p>
          </div>

          <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center lg:shrink-0">
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              {isZh ? 'API 投稿 / 思维链润色' : 'API Upload / Polish'}
            </button>
            <button
              type="button"
              onClick={handleRunTenCaseBatch}
              disabled={batchRunning || Boolean(pipeline?.isRunning)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              {batchRunning || pipeline?.isRunning ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {batchRunning || pipeline?.isRunning
                ? isZh
                  ? '正在搜索并撰写 10 篇案例...'
                  : 'Searching & Writing 10 Cases...'
                : isZh
                  ? '立即搜索撰写 10 篇案例'
                  : 'Run 10-Case AI Search & Write'}
            </button>
          </div>
        </div>

        {/* 4-KPI Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-5 lg:grid-cols-4 dark:border-slate-800">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 sm:px-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isZh ? '已收录深度案例' : 'Published Case Studies'}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xl font-bold tabular-nums text-slate-950 sm:text-2xl dark:text-white">
                {metrics?.totalCases ?? cases.length}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isZh ? '篇完整商业复盘' : 'verified dossiers'}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 sm:px-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isZh ? '样本合计公开月收入' : 'Combined Reported MRR'}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xl font-bold tabular-nums text-emerald-700 sm:text-2xl dark:text-emerald-400">
                {formatCompactUsd(metrics?.combinedMonthlyRevenueUsd ?? 0)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                /mo · avg {formatCompactUsd(metrics?.avgMonthlyRevenueUsd ?? 0)}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 sm:px-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isZh ? '纯个人 / 独立开发占比' : 'Solo-Founder Share'}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xl font-bold tabular-nums text-slate-950 sm:text-2xl dark:text-white">
                {metrics?.soloFounderPct ?? 0}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                · {metrics?.paidUpfrontOrLifetimePct ?? 0}% {isZh ? '买断制' : 'paid upfront'}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 sm:px-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isZh ? '4 小时自动采编倒计时' : 'Next 4h 10-Case Batch'}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xl font-bold tabular-nums text-blue-700 sm:text-2xl dark:text-blue-400">
                {nextBatchCountdown}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {pipeline?.autoBatchEnabled
                  ? isZh
                    ? '自动运行中'
                    : 'Auto ON'
                  : isZh
                    ? '已暂停'
                    : 'Paused'}
              </span>
            </div>
          </div>
        </div>

        {bannerMessage && (
          <div
            className={`mt-4 rounded-lg border px-4 py-3 text-xs font-medium ${
              bannerMessage.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
            }`}
          >
            {bannerMessage.text}
          </div>
        )}
      </section>

      {/* Filter & Search Bar */}
      <section className="mt-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/70">
        <div className="relative flex-1 lg:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={
              isZh
                ? '搜索产品名、开发者、技术栈或增长渠道...'
                : 'Search product, founder, tech stack, or growth channel...'
            }
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">{isZh ? '全部分类' : 'All Categories'}</option>
            {CASE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by platform"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as CaseStudyPlatform | 'all');
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">{isZh ? '全部平台' : 'All Platforms'}</option>
            <option value="ios">iOS / macOS</option>
            <option value="android">Android</option>
            <option value="cross_platform">Cross-Platform</option>
            <option value="web_mobile">Web + Mobile</option>
          </select>

          <select
            aria-label="Filter by monetization"
            value={monetization}
            onChange={(e) => {
              setMonetization(e.target.value as CaseStudyMonetization | 'all');
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">{isZh ? '全部商业模式' : 'All Models'}</option>
            <option value="paid_upfront">{isZh ? '付费买断' : 'Paid Upfront'}</option>
            <option value="subscription">{isZh ? '订阅制' : 'Subscription'}</option>
            <option value="hybrid">{isZh ? '混合变现' : 'Hybrid'}</option>
            <option value="lifetime">{isZh ? '终身买断' : 'Lifetime'}</option>
          </select>

          <select
            aria-label="Sort case studies"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as 'newest' | 'revenue' | 'views');
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="newest">{isZh ? '最新发布' : 'Sort: Newest'}</option>
            <option value="revenue">{isZh ? '收入最高' : 'Sort: Highest Revenue'}</option>
            <option value="views">{isZh ? '最多阅读' : 'Sort: Most Read'}</option>
          </select>
        </div>
      </section>

      {/* Featured Lead Case Study */}
      {!loading && featuredCase && (
        <article
          onClick={() => onOpenCase(featuredCase.slug)}
          className="mt-6 grid cursor-pointer grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-white p-6 transition-colors hover:border-blue-400 lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-500"
        >
          <div className="flex flex-col justify-between lg:col-span-8">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {isZh ? '本期头条案例' : 'LEAD CASE STUDY'}
                </span>
                <span>·</span>
                <span>{featuredCase.category}</span>
                <span>·</span>
                <span>{PLATFORM_LABELS[featuredCase.platform]}</span>
                <span>·</span>
                <span className="font-mono">{featuredCase.publishedAt}</span>
              </div>

              <h2 className="mt-2.5 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                {featuredCase.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {featuredCase.summary}
              </p>

              {featuredCase.keyTakeaways.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  {featuredCase.keyTakeaways.slice(0, 3).map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-0.5 font-mono text-blue-600 dark:text-blue-400">
                        0{idx + 1}
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {featuredCase.founderName}
                </span>{' '}
                <span className="font-mono text-slate-500">{featuredCase.founderHandle}</span> ·{' '}
                {featuredCase.productName}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                {isZh ? '阅读完整拆解报告' : 'Read Full Case Study'}
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>

          {/* Right Dossier Box */}
          <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/80 p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isZh ? '核心经营快照' : 'Unit Economics Snapshot'}
              </div>
              <div className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                {featuredCase.revenueLabel}
              </div>
              <dl className="mt-4 divide-y divide-slate-200/80 text-xs dark:divide-slate-800">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '商业模式' : 'Model'}
                  </dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {MONETIZATION_LABELS[featuredCase.monetizationModel][isZh ? 'zh' : 'en']}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? 'MVP 周期' : 'Build Time'}
                  </dt>
                  <dd className="font-mono font-medium text-slate-900 dark:text-white">
                    {featuredCase.buildTimeLabel}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '团队规模' : 'Team Size'}
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {featuredCase.teamSize}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '技术栈' : 'Stack'}
                  </dt>
                  <dd className="max-w-[180px] truncate text-right font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {featuredCase.techStack.slice(0, 3).join(' · ')}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="mt-3 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {featuredCase.aiModel} · {featuredCase.readMinutes} min read
            </div>
          </div>
        </article>
      )}

      {/* Case Studies 3-Column Grid */}
      <section className="mt-6">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60"
              />
            ))}
          </div>
        ) : gridCases.length === 0 && !featuredCase ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900/60">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isZh ? '暂无匹配的个人开发案例' : 'No indie case studies match these filters'}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isZh
                ? '尝试清空搜索词或重置分类、平台筛选条件。'
                : 'Try clearing your search query or switching category and platform filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('all');
                setPlatform('all');
                setMonetization('all');
                setQ('');
                setPage(1);
              }}
              className="mt-4 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isZh ? '重置筛选' : 'Reset filters'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {gridCases.map((item) => (
              <article
                key={item.id}
                onClick={() => onOpenCase(item.slug)}
                className="group flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-500"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate font-medium">
                      {item.category} · {PLATFORM_LABELS[item.platform]}
                    </span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {item.revenueLabel}
                    </span>
                  </div>

                  <h3 className="mt-2.5 line-clamp-2 text-base font-bold leading-snug text-slate-950 transition-colors group-hover:text-blue-600 dark:text-white dark:group-hover:text-blue-400">
                    {item.title}
                  </h3>

                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.summary}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 truncate">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.productName}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {' '}
                        · {item.founderName}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {item.teamSize}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {MONETIZATION_LABELS[item.monetizationModel][isZh ? 'zh' : 'en']} ·{' '}
                      {item.buildTimeLabel}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" />
                      {item.readMinutes}m
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
            <span className="font-mono text-slate-500 dark:text-slate-400">
              Page {data.page} / {data.totalPages} ({data.total} cases)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isZh ? '上一页' : 'Previous'}
              </button>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {isZh ? '下一页' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4-Hour Automated Search + Thinking Writer Batch History */}
      {pipeline && pipeline.recentBatches.length > 0 && (
        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                {isZh
                  ? '每 4 小时自动搜索与思维链撰写流水线日志 (10 篇/批次)'
                  : '4-Hour Automated Search & Thinking-API Writer Pipeline Log (10 Cases/Batch)'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                UTC Slots: {pipeline.utcSlots.join(' · ')} · Model: {pipeline.aiModel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              <span>{isZh ? '查看 API 接口文档' : 'View API Docs'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4">{isZh ? '完成时间' : 'Completed'}</th>
                  <th className="py-2 pr-4">{isZh ? '触发方式' : 'Trigger'}</th>
                  <th className="py-2 pr-4">{isZh ? '搜索主题' : 'Search Theme'}</th>
                  <th className="py-2 pr-4 text-right">{isZh ? '搜索/润色/发布' : 'Search/Polish/Pub'}</th>
                  <th className="py-2 text-right">{isZh ? '状态' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pipeline.recentBatches.slice(0, 6).map((batch) => (
                  <tr key={batch.id} className="text-slate-700 dark:text-slate-300">
                    <td className="py-2.5 pr-4 font-mono text-[11px] tabular-nums">
                      {batch.completedAt.replace('T', ' ').slice(0, 16)} UTC
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px]">{batch.trigger}</td>
                    <td className="py-2.5 pr-4 max-w-xs truncate font-medium text-slate-900 dark:text-white">
                      {batch.searchTheme}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {batch.searchedCount} → {batch.polishedCount} →{' '}
                      <strong className="text-slate-950 dark:text-white">
                        {batch.publishedCount}/{batch.targetCount}
                      </strong>
                    </td>
                    <td className="py-2.5 text-right font-mono text-[11px] font-semibold">
                      <span
                        className={
                          batch.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : batch.status === 'partial'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {batch.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <PublishCaseModal
        open={publishOpen}
        locale={locale}
        onClose={() => setPublishOpen(false)}
        onPublished={(newItem) => {
          setBannerMessage({
            kind: 'success',
            text: isZh
              ? `案例《${newItem.productName}》已发布上线！`
              : `Published indie case study "${newItem.productName}" live!`,
          });
          loadData();
        }}
      />
    </div>
  );
}
