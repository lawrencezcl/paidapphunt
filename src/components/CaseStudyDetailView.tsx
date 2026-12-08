import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  MapPin,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../lib/api';
import type { Locale } from '../lib/i18n';
import { applyDocumentSeo, buildCaseStudySeo } from '../lib/seo';
import type { IndieCaseStudy } from '../types/radar';

interface CaseStudyDetailViewProps {
  slug: string;
  locale: Locale;
  onBack: () => void;
  onOpenCase: (slug: string) => void;
}

export function CaseStudyDetailView({
  slug,
  locale,
  onBack,
  onOpenCase,
}: CaseStudyDetailViewProps) {
  const isZh = locale === 'zh';
  const [item, setItem] = useState<IndieCaseStudy | null>(null);
  const [related, setRelated] = useState<IndieCaseStudy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showThinking, setShowThinking] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getCaseStudy(slug)
      .then((res) => {
        if (!active) return;
        setItem(res.item);
        setRelated(res.related);
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        applyDocumentSeo(buildCaseStudySeo(res.item, origin));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Case study not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1160px] space-y-4">
        <div className="h-8 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {isZh ? '未找到该个人开发案例' : 'Indie Case Study Not Found'}
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {error || 'This case study may have been moved or removed.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isZh ? '返回成功案例列表' : 'Back to Indie Cases'}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1160px]">
      {/* Breadcrumb Back */}
      <div className="mb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isZh ? '返回个人开发成功案例库' : 'Back to Indie Cases'}
        </button>

        <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {item.readMinutes} min
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Eye className="h-3.5 w-3.5" />
            {item.viewCount.toLocaleString()}
          </span>
          <span>{item.publishedAt}</span>
        </div>
      </div>

      {/* Main 2-Column Editorial Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Prose Column */}
        <article className="lg:col-span-8">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {item.category}
              </span>
              <span>·</span>
              <span>{item.productName}</span>
              <span>·</span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {item.revenueLabel}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-3xl dark:text-white">
              {item.title}
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {item.subtitle}
            </p>

            {/* Executive Summary Box */}
            <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-sm leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isZh ? '核心提炼 (TL;DR)' : 'Executive Summary'}
              </div>
              {item.summary}
            </div>

            {/* Collapsible Thinking-API Editorial Reasoning Notes */}
            {item.thinkingSummary && (
              <div className="mt-4 rounded-lg border border-blue-200/80 bg-blue-50/50 dark:border-blue-900/60 dark:bg-blue-950/20">
                <button
                  type="button"
                  onClick={() => setShowThinking((prev) => !prev)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-blue-900 dark:text-blue-200"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    {isZh
                      ? `思维链 API 润色与商业推演摘要 (${item.aiModel})`
                      : `Chain-of-Thought Editorial Thesis (${item.aiModel})`}
                  </span>
                  {showThinking ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {showThinking && (
                  <div className="border-t border-blue-200/70 px-4 py-3 text-xs leading-relaxed text-blue-950/90 dark:border-blue-900/50 dark:text-blue-200/90">
                    {item.thinkingSummary}
                  </div>
                )}
              </div>
            )}

            {/* Full Long-Form Markdown Body */}
            <div className="mt-7 max-w-[740px] space-y-4 text-[15px] leading-7 text-slate-800 dark:text-slate-200 [&_h2]:mt-8 [&_h2]:border-b [&_h2]:border-slate-200 [&_h2]:pb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-slate-950 dark:[&_h2]:border-slate-800 dark:[&_h2]:text-white [&_h3]:mt-5 [&_h3]:text-base [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5 [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 dark:[&_td]:border-slate-700 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold dark:[&_th]:border-slate-700 dark:[&_th]:bg-slate-800/70 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {item.markdownContent}
              </ReactMarkdown>
            </div>

            {/* Verified Grounding Citations */}
            {item.groundingSources.length > 0 && (
              <div className="mt-8 border-t border-slate-200 pt-5 dark:border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isZh ? '核验参考来源 (Search Grounding)' : 'Verified Reference Sources'}
                </h3>
                <ul className="mt-2.5 space-y-1.5">
                  {item.groundingSources.map((src, idx) => (
                    <li key={idx}>
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Globe className="h-3.5 w-3.5 shrink-0" />
                        <span>{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </article>

        {/* Right Sticky Dossier Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isZh ? '开发者与产品档案' : 'Founder & Product Dossier'}
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-extrabold text-slate-950 dark:text-white">
                  {item.productName}
                </h2>
                <span className="font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {item.revenueLabel}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-200">
                  {item.founderName}
                </span>
                <span className="font-mono">{item.founderHandle}</span>
                {item.founderLocation && (
                  <span className="inline-flex items-center gap-0.5">
                    · <MapPin className="h-3 w-3" /> {item.founderLocation}
                  </span>
                )}
              </div>

              {item.productUrl && (
                <a
                  href={item.productUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <span>{isZh ? '访问产品官网 / 商店' : 'Visit Product Website'}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '商业模式' : 'Monetization'}
                  </dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {item.monetizationModel.replace('_', ' ')}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? 'MVP 周期' : 'MVP Build Time'}
                  </dt>
                  <dd className="font-mono font-medium text-slate-900 dark:text-white">
                    {item.buildTimeLabel}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '团队人数' : 'Team Size'}
                  </dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {item.teamSize}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isZh ? '入库来源' : 'Origin'}
                  </dt>
                  <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {item.sourceOrigin}
                  </dd>
                </div>
              </dl>

              {item.techStack.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Layers className="h-3 w-3" />
                    {isZh ? '核心技术栈' : 'Core Tech Stack'}
                  </div>
                  <p className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                    {item.techStack.join(' · ')}
                  </p>
                </div>
              )}

              {item.growthChannels.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isZh ? '冷启动与获客渠道' : 'Growth Channels'}
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {item.growthChannels.map((ch, i) => (
                      <li key={i}>• {ch}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {item.keyTakeaways.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isZh ? '独立开发者可复用启示' : 'Key Actionable Takeaways'}
                </div>
                <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {item.keyTakeaways.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-0.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                        0{idx + 1}
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Related Case Studies */}
      {related.length > 0 && (
        <section className="mt-10 border-t border-slate-200 pt-6 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-950 dark:text-white">
            {isZh ? '更多个人开发成功案例' : 'More Successful Indie Developer Cases'}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {related.map((rel) => (
              <article
                key={rel.id}
                onClick={() => onOpenCase(rel.slug)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-500"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{rel.category}</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {rel.revenueLabel}
                  </span>
                </div>
                <h3 className="mt-1.5 line-clamp-2 text-sm font-bold text-slate-950 dark:text-white">
                  {rel.title}
                </h3>
                <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {rel.productName} · {rel.founderName}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
