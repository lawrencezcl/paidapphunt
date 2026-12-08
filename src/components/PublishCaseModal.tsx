import { Check, Code2, Copy, Sparkles, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type CaseStudyPublishPayload } from '../lib/api';
import { CASE_CATEGORIES } from '../lib/caseStudies';
import type { Locale } from '../lib/i18n';
import type {
  CaseStudyMonetization,
  CaseStudyPlatform,
  IndieCaseStudy,
} from '../types/radar';

interface PublishCaseModalProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onPublished: (item: IndieCaseStudy) => void;
}

export function PublishCaseModal({
  open,
  locale,
  onClose,
  onPublished,
}: PublishCaseModalProps) {
  const isZh = locale === 'zh';
  const [tab, setTab] = useState<'form' | 'api'>('form');
  const [productName, setProductName] = useState('');
  const [founderName, setFounderName] = useState('');
  const [founderHandle, setFounderHandle] = useState('');
  const [founderLocation, setFounderLocation] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [platform, setPlatform] = useState<CaseStudyPlatform>('ios');
  const [category, setCategory] = useState<string>('Productivity');
  const [revenueLabel, setRevenueLabel] = useState('$15K MRR');
  const [monetizationModel, setMonetizationModel] =
    useState<CaseStudyMonetization>('paid_upfront');
  const [buildTimeLabel, setBuildTimeLabel] = useState('4 weeks MVP');
  const [teamSize, setTeamSize] = useState('Solo (1)');
  const [techStackRaw, setTechStackRaw] = useState('SwiftUI, SQLite, StoreKit 2');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [polishWithThinking, setPolishWithThinking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://paidapphunt.icu';

  const singleApiCurl = `curl -X POST "${origin}/api/cases" \\
  -H "Content-Type: application/json" \\
  -d '{
    "productName": "FocusForge",
    "founderName": "Elena Park",
    "founderHandle": "@elenabuilds",
    "platform": "ios",
    "category": "Productivity",
    "revenueLabel": "$18K MRR",
    "monetizationModel": "paid_upfront",
    "polishWithThinking": true,
    "rawNotes": "Solo developer shipped an offline Pomodoro & soundscape utility in SwiftUI in 3 weeks, reached #4 Top Paid via Reddit and App Store ASO."
  }'`;

  const batchApiCurl = `curl -X POST "${origin}/api/cases/batch-generate" \\
  -H "Content-Type: application/json" \\
  -d '{
    "batchSize": 10,
    "trigger": "cron",
    "topicHint": "Profitable solo iOS & Android paid utility apps"
  }'`;

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const techStack = techStackRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: CaseStudyPublishPayload = {
        productName: productName.trim(),
        founderName: founderName.trim(),
        founderHandle: founderHandle.trim() || undefined,
        founderLocation: founderLocation.trim() || undefined,
        productUrl: productUrl.trim() || undefined,
        platform,
        category,
        revenueLabel: revenueLabel.trim() || '$10K MRR',
        monetizationModel,
        buildTimeLabel: buildTimeLabel.trim() || '4 weeks MVP',
        teamSize: teamSize.trim() || 'Solo (1)',
        techStack,
        title: title.trim() || undefined,
        polishWithThinking,
        ...(polishWithThinking
          ? { rawNotes: content.trim() }
          : { markdownContent: content.trim() }),
      };

      const res = await api.publishCaseStudy(payload);
      onPublished(res.item);
      setProductName('');
      setFounderName('');
      setTitle('');
      setContent('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isZh
            ? '发布失败，请检查必填字段或 API 配置。'
            : 'Unable to publish case study.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? 'API 撰写与发布个人开发案例' : 'Publish or Polish Indie Case Study'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-950 dark:text-white">
              {isZh ? 'API 案例投稿与思维链润色发布' : 'API Case Publisher & Thinking-API Polisher'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isZh
                ? '提交原始案例样本由思维链 API 深度润色扩写，或直接通过 REST API 上传发布。'
                : 'Submit raw case notes for Gemini Thinking-API polishing, or upload structured Markdown directly via REST API.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={() => setTab('form')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'form'
                ? 'bg-slate-950 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            {isZh ? '在线投稿 / 思维链润色' : 'Interactive Publish'}
          </button>
          <button
            type="button"
            onClick={() => setTab('api')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'api'
                ? 'bg-slate-950 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            {isZh ? 'REST API & 4h 定时任务接口' : 'REST API & 4h Cron Docs'}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'form' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Thinking API Toggle */}
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30">
                <input
                  type="checkbox"
                  checked={polishWithThinking}
                  onChange={(e) => setPolishWithThinking(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <div className="text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-blue-950 dark:text-blue-200">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    {isZh
                      ? '启用思维链 API (Thinking HIGH) 深度润色与撰写'
                      : 'Polish & Expand with Chain-of-Thought Thinking API (Thinking HIGH)'}
                  </div>
                  <p className="mt-0.5 text-blue-800/80 dark:text-blue-300/80">
                    {isZh
                      ? '开启后只需输入产品名、开发者与简短素材，后台自动调用思维链模型补全 5 节完整拆解文章与商业测算表；关闭则直接发布你填写的标题与 Markdown 正文。'
                      : 'When enabled, enter short raw notes and the server Thinking API writes a full 5-section editorial article with unit-economics tables. Disable to upload finished Markdown directly.'}
                  </p>
                </div>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '产品名称 *' : 'Product Name *'}
                  </label>
                  <input
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Dark Noise"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '个人开发者姓名 *' : 'Founder Name *'}
                  </label>
                  <input
                    required
                    value={founderName}
                    onChange={(e) => setFounderName(e.target.value)}
                    placeholder="e.g. Charlie Chapman"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '社交账号 (X / GitHub)' : 'Founder Handle'}
                  </label>
                  <input
                    value={founderHandle}
                    onChange={(e) => setFounderHandle(e.target.value)}
                    placeholder="@handle"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '公开营收规模' : 'Reported Revenue'}
                  </label>
                  <input
                    value={revenueLabel}
                    onChange={(e) => setRevenueLabel(e.target.value)}
                    placeholder="$18K MRR"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '平台' : 'Platform'}
                  </label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as CaseStudyPlatform)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="ios">iOS / macOS</option>
                    <option value="android">Android</option>
                    <option value="cross_platform">Cross-Platform (iOS + Android)</option>
                    <option value="web_mobile">Web + Mobile</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '赛道分类' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {CASE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '商业模式' : 'Monetization Model'}
                  </label>
                  <select
                    value={monetizationModel}
                    onChange={(e) =>
                      setMonetizationModel(e.target.value as CaseStudyMonetization)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="paid_upfront">Paid Upfront</option>
                    <option value="subscription">Subscription</option>
                    <option value="hybrid">Hybrid (Sub + Lifetime)</option>
                    <option value="lifetime">One-Time Lifetime</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '产品官网 / 商店链接' : 'Product URL'}
                  </label>
                  <input
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? 'MVP 开发周期 / 团队' : 'MVP Build Time'}
                  </label>
                  <input
                    value={buildTimeLabel}
                    onChange={(e) => setBuildTimeLabel(e.target.value)}
                    placeholder="4 weeks MVP"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isZh ? '技术栈 (逗号分隔)' : 'Tech Stack (comma-separated)'}
                  </label>
                  <input
                    value={techStackRaw}
                    onChange={(e) => setTechStackRaw(e.target.value)}
                    placeholder="SwiftUI, SQLite, StoreKit 2"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {!polishWithThinking && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {isZh ? '案例文章标题 *' : 'Article Headline *'}
                    </label>
                    <input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="How Solo Developer Built X to $15K MRR..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {isZh ? '团队人数' : 'Team Size'}
                    </label>
                    <input
                      value={teamSize}
                      onChange={(e) => setTeamSize(e.target.value)}
                      placeholder="Solo (1)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {isZh ? '所在地区' : 'Founder Location'}
                    </label>
                    <input
                      value={founderLocation}
                      onChange={(e) => setFounderLocation(e.target.value)}
                      placeholder="Remote / Global"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {polishWithThinking
                    ? isZh
                      ? '案例原始素材 / 采访要点 (思维链 API 将自动润色为深度长文)'
                      : 'Raw Case Notes / Discovery Sample (Thinking API will polish & expand)'
                    : isZh
                      ? '完整 Markdown 正文 (至少 80 字符) *'
                      : 'Full Markdown Article Body (min 80 chars) *'}
                </label>
                <textarea
                  required={!polishWithThinking}
                  rows={5}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={
                    polishWithThinking
                      ? 'Paste facts about origin story, pricing, cold-start channels, and technical stack...'
                      : '## 1. Origin\nWrite your structured Markdown case study...'
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  {polishWithThinking ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {submitting
                    ? isZh
                      ? '思维链处理中...'
                      : 'Publishing...'
                    : polishWithThinking
                      ? isZh
                        ? '思维链润色并发布'
                        : 'Polish with Thinking API & Publish'
                      : isZh
                        ? '直接上传发布'
                        : 'Upload & Publish Now'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5 text-xs">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    1. {isZh ? '单篇投稿 / 思维链润色上传 API' : 'Single Case Upload / Thinking-API Polish Endpoint'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopy('single', singleApiCurl)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedId === 'single' ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedId === 'single' ? 'Copied' : 'Copy cURL'}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800">
                  {singleApiCurl}
                </pre>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    2. {isZh ? '每 4 小时自动搜索 + 思维链撰写 10 篇案例并上传' : '4-Hour 10-Case Search + Thinking-API Batch Writer Endpoint'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleCopy('batch', batchApiCurl)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {copiedId === 'batch' ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedId === 'batch' ? 'Copied' : 'Copy cURL'}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-800">
                  {batchApiCurl}
                </pre>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                <strong className="text-slate-900 dark:text-white">
                  {isZh ? '自动化定时策略：' : 'Automated Schedule:'}
                </strong>{' '}
                {isZh
                  ? '后台定时器与 GitHub Actions 每 4 小时（UTC 00/04/08/12/16/20，cron: 0 */4 * * *）自动触发搜索 API 采集最新个人开发成功案例，经由思维链模型（Thinking HIGH）逐篇润色撰写 10 篇文章后自动去重上传至本栏目。'
                  : 'Both the server scheduler and GitHub Actions run every 4 hours (UTC 00/04/08/12/16/20, cron: 0 */4 * * *), searching live web sources for 10 unique indie cases, polishing each with Thinking HIGH, and uploading directly to /cases.'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
