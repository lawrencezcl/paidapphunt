import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Link2,
  List,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, type TeardownDetailResponse } from '../lib/api';
import { COPY, type Locale } from '../lib/i18n';
import {
  COUNTRY_META,
  extractMarkdownHeadings,
  formatCompactNumber,
  formatFileSize,
  isSafeHttpUrl,
} from '../lib/radar';
import { applyDocumentSeo, buildTeardownSeo } from '../lib/seo';
import {
  computeForensicVerdict,
  type ForensicVerdictCode,
} from '../lib/teardownSynthesizer';
import type { AuthUser, CountryCode, VoteType } from '../types/radar';
import { AppGeoSnapshot } from './AppGeoSnapshot';
import { AppIcon } from './AppIcon';
import { EmbedBadge } from './EmbedBadge';
import { IndieEconomicsCalculator } from './IndieEconomicsCalculator';
import { ScreenshotGallery } from './ScreenshotGallery';

function headingSlug(node: ReactNode): string {
  const raw =
    typeof node === 'string'
      ? node
      : Array.isArray(node)
        ? node.map((c) => (typeof c === 'string' ? c : '')).join('')
        : '';
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 48);
}

const VERDICT_ACCENT: Record<
  ForensicVerdictCode,
  { surface: string; label: string; score: string }
> = {
  PRIME_HIJACK: {
    surface: 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20',
    label: 'text-emerald-700 dark:text-emerald-400',
    score: 'text-emerald-700 dark:text-emerald-300',
  },
  ZOMBIE_GOLDMINE: {
    surface: 'border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20',
    label: 'text-amber-700 dark:text-amber-400',
    score: 'text-amber-700 dark:text-amber-300',
  },
  NICHE_WEDGE: {
    surface: 'border-blue-200 bg-blue-50/40 dark:border-blue-900/60 dark:bg-blue-950/20',
    label: 'text-blue-700 dark:text-blue-400',
    score: 'text-blue-700 dark:text-blue-300',
  },
  CRAFT_FORTRESS: {
    surface: 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900',
    label: 'text-slate-700 dark:text-slate-300',
    score: 'text-slate-800 dark:text-slate-200',
  },
};

interface TeardownDetailViewProps {
  slug: string;
  locale: Locale;
  user: AuthUser | null;
  token: string | null;
  isSaved: (appId: string) => boolean;
  onToggleSave: (appId: string) => void;
  onBack: () => void;
  onNavigateArsenal: () => void;
  onRequireAuth: () => void;
  onRunLiveAudit?: (storeId: string, country: CountryCode) => void;
}

export function TeardownDetailView({
  slug,
  locale,
  user,
  token,
  isSaved,
  onToggleSave,
  onBack,
  onNavigateArsenal,
  onRequireAuth,
  onRunLiveAudit,
}: TeardownDetailViewProps) {
  const t = COPY[locale];
  const [data, setData] = useState<TeardownDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [voting, setVoting] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [readProgress, setReadProgress] = useState(0);

  const loadTeardown = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getTeardown(slug, token)
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : 'Unable to load teardown report.',
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [slug, token]);

  useEffect(() => {
    loadTeardown();
  }, [loadTeardown]);

  useEffect(() => {
    if (!data) return;
    const usPrice =
      data.crossRegionPrices.find((p) => p.country === 'us' && p.price > 0)?.price ??
      data.crossRegionPrices.find((p) => p.price > 0)?.price;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    applyDocumentSeo(buildTeardownSeo(data.app, data.teardown, usPrice, origin));
  }, [data]);

  useEffect(() => {
    const onScroll = () => {
      const scrollable =
        document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        setReadProgress(0);
        return;
      }
      setReadProgress(Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [data]);

  const tocHeadings = useMemo(() => {
    if (!data) return [];
    const combined = [
      data.teardown.publicMarkdown,
      data.teardown.gatedMarkdown ?? '',
    ].join('\n\n');
    return extractMarkdownHeadings(combined);
  }, [data]);

  const verdict = useMemo(
    () => (data ? computeForensicVerdict(data.app, data.crossRegionPrices) : null),
    [data],
  );

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore if clipboard permission denied
    }
  };

  const handleVote = async (voteType: VoteType) => {
    if (!data) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setVoting(true);
    setActionError(null);
    try {
      const updated = await api.voteTeardown(data.teardown.id, voteType, token);
      setData((prev) =>
        prev
          ? {
              ...prev,
              userVote: updated.userVote,
              teardown: {
                ...prev.teardown,
                voteWorthBuilding: updated.voteWorthBuilding,
                voteTooCrowded: updated.voteTooCrowded,
                voteBuildingNow: updated.voteBuildingNow,
              },
            }
          : prev,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Vote failed.');
    } finally {
      setVoting(false);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setCommentSubmitting(true);
    setActionError(null);
    try {
      const res = await api.addComment(data.teardown.id, commentBody, token);
      setData((prev) =>
        prev
          ? {
              ...prev,
              comments: [res.comment, ...prev.comments],
            }
          : prev,
      );
      setCommentBody('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not post comment.',
      );
    } finally {
      setCommentSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading teardown report...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Teardown Unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {error || 'Report not found.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-blue-600"
        >
          {t.backToRadar}
        </button>
      </div>
    );
  }

  const { app, teardown, unlocked, crossRegionPrices, matchedTools, comments, userVote } =
    data;

  return (
    <div className="space-y-8">
      {/* Ultra-thin Top Reading Progress Bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-16 z-20 h-0.5 bg-transparent"
      >
        <div
          className="h-full bg-blue-600 transition-[width] duration-150 dark:bg-blue-400"
          style={{ width: `${readProgress}%` }}
        />
      </div>

      {/* Breadcrumb + Copy Link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.backToRadar}
          </button>
          <span aria-hidden="true">/</span>
          <span>Teardown</span>
          <span aria-hidden="true">/</span>
          <span className="truncate font-medium text-slate-900 dark:text-slate-200">
            {app.name}
          </span>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleSave(app.id)}
            aria-pressed={isSaved(app.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              isSaved(app.id)
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isSaved(app.id) ? 'fill-current' : ''}`} />
            {isSaved(app.id) ? t.savedIdea : t.saveIdea}
          </button>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Link Copied
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Share Report
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main 2-column Editorial Layout */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Primary Report Column */}
        <article className="lg:col-span-8 space-y-8">
          <header className="space-y-4 border-b border-slate-200 pb-6 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <AppIcon
                name={app.name}
                iconUrl={app.iconUrl}
                accent={app.iconAccent}
                size="lg"
              />
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {app.platform === 'android' ? 'Android (AOS)' : 'iOS'}
                  </span>
                  <span>·</span>
                  <span>{app.developer}</span>
                  <span>·</span>
                  <span>{app.primaryGenre}</span>
                  <span>·</span>
                  <span>
                    ID <span className="font-mono">{app.storeId}</span>
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Clock className="h-3 w-3" />
                    {teardown.readMinutes || 4} min read
                  </span>
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                  {teardown.title}
                </h1>
              </div>
            </div>

            <p className="text-base leading-relaxed text-slate-700 dark:text-slate-300">
              {teardown.tldrSummary}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              {teardown.payReasonTags.map((tag, idx) => (
                <span key={tag}>
                  {idx > 0 && (
                    <span className="mr-3 text-slate-300 dark:text-slate-700">·</span>
                  )}
                  {tag}
                </span>
              ))}
            </div>
          </header>

          {/* 50-Word GEO Snapshot */}
          <AppGeoSnapshot
            name={app.name}
            slug={teardown.slug}
            monetizationModel={
              app.monetizationType === 'paid_upfront'
                ? 'paid upfront'
                : app.monetizationType === 'subscription'
                  ? 'subscription'
                  : 'freemium with in-app purchases'
            }
            growthChannel={`${app.platform === 'android' ? 'Google Play' : 'Apple App Store'} (${app.primaryGenre})`}
            replicableTactic={
              teardown.painPoints?.[0]?.indieHijackAngle || teardown.moatType
            }
            updatedAt={
              teardown.publishedAt?.slice(0, 10) ||
              app.currentVersionReleaseDate?.slice(0, 10)
            }
          />

          {/* Executive Forensic Verdict & Deal Scorecard */}
          {verdict && (
            <section
              aria-label="Executive Forensic Verdict"
              className={`rounded-xl border p-5 sm:p-6 ${VERDICT_ACCENT[verdict.verdictCode].surface}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p
                  className={`font-mono text-xs font-bold uppercase tracking-wider ${VERDICT_ACCENT[verdict.verdictCode].label}`}
                >
                  Forensic Verdict · {verdict.verdictLabel}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  Hijack Score{' '}
                  <span
                    className={`text-sm font-extrabold ${VERDICT_ACCENT[verdict.verdictCode].score}`}
                  >
                    {verdict.hijackScore}/100
                  </span>
                </p>
              </div>

              <p className="mt-2.5 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                {verdict.verdictThesis}
              </p>

              <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4 dark:border-slate-800">
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Est. Lifetime Gross
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                    {verdict.estLifetimeGrossLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    For $5k/mo Net
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-white">
                    {verdict.buyersPerDayFor5kNet} buyers/day
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Update Cadence
                  </dt>
                  <dd className="mt-1 text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
                    {verdict.stalenessLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Sub-Niche Playbook
                  </dt>
                  <dd className="mt-1 text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100">
                    {verdict.subNicheLabel}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Official Store Screenshots Gallery + Lightbox */}
          <ScreenshotGallery
            appName={app.name}
            platform={app.platform}
            screenshots={teardown.screenshots ?? app.screenshots ?? []}
          />

          {/* Public Sections 1–3 (SEO Indexable) */}
          <div className="teardown-prose text-slate-800 dark:text-slate-200">
            <Markdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                h2: ({ children, ...props }) => (
                  <h2
                    id={headingSlug(children)}
                    className="scroll-mt-24"
                    {...props}
                  >
                    {children}
                  </h2>
                ),
              }}
            >
              {teardown.publicMarkdown}
            </Markdown>
          </div>

          {/* Server-Enforced Auth Wall OR Unlocked Sections 4–5 */}
          {!unlocked && teardown.hasGate ? (
            <section
              aria-label="Sign in to unlock hijack playbook and tech stack"
              className="rounded-xl border border-slate-300 bg-white p-7 dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Lock className="h-5 w-5" />
                </div>
                <div className="space-y-3">
                  <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                    {t.lockedTitle}
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {t.lockedDesc}
                  </p>
                  <p className="font-mono text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Unlocked inside: {teardown.painPointCount} verified 1–2★ hijack plays · 3-slide
                    Storefront Screenshot Script · 5 long-tail ASO keywords ·{' '}
                    {app.platform === 'android'
                      ? 'Kotlin + Room SQLite starter code'
                      : 'SwiftUI + SQLite starter code'}{' '}
                    · 30-day sprint &amp; risk audit · {matchedTools.length} GitHub repos
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                    >
                      {t.unlockCta}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <div className="space-y-8">
              {teardown.gatedMarkdown && (
                <div className="teardown-prose text-slate-800 dark:text-slate-200">
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    skipHtml
                    components={{
                      h2: ({ children, ...props }) => (
                        <h2
                          id={headingSlug(children)}
                          className="scroll-mt-24"
                          {...props}
                        >
                          {children}
                        </h2>
                      ),
                    }}
                  >
                    {teardown.gatedMarkdown}
                  </Markdown>
                </div>
              )}

              {/* Structured Pain-Point Hijack Table */}
              {teardown.painPoints.length > 0 && (
                <section className="space-y-4 border-t border-slate-200 pt-6 dark:border-slate-800">
                  <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                    Structured 1–2 Star Pain-Point Hijack Matrix
                  </h2>
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                    {teardown.painPoints.map((point, idx) => (
                      <div key={idx} className="space-y-2 p-5">
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          0{idx + 1}. {point.issue}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            Review evidence:{' '}
                          </span>
                          {point.userQuoteSummary}
                        </p>
                        <p className="text-sm text-emerald-800 dark:text-emerald-300">
                          <span className="font-semibold">Indie hijack angle: </span>
                          {point.indieHijackAngle}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Structured Tech Stack + Matched GitHub Repos */}
              {teardown.techStack && (
                <section className="space-y-4 border-t border-slate-200 pt-6 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                      MVP Stack &amp; Matched GitHub Arsenal
                    </h2>
                    <button
                      type="button"
                      onClick={onNavigateArsenal}
                      className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Browse full arsenal →
                    </button>
                  </div>

                  <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Primary Framework
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
                        {teardown.techStack.framework}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Local Persistence
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
                        {teardown.techStack.localStorage}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Key System APIs
                      </dt>
                      <dd className="mt-1 font-mono text-xs text-slate-800 dark:text-slate-200">
                        {teardown.techStack.keySystemApis.join(' · ')}
                      </dd>
                    </div>
                  </dl>

                  {matchedTools.length > 0 && (
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                      {matchedTools.map((tool) => {
                        const safeHref =
                          tool.htmlUrl && isSafeHttpUrl(tool.htmlUrl)
                            ? tool.htmlUrl
                            : `https://github.com/${tool.repoFullName}`;
                        return (
                          <div
                            key={tool.repoFullName}
                            className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="space-y-1">
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400"
                              >
                                {tool.repoFullName}
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              {tool.aiIndieUseCase && (
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                  {tool.aiIndieUseCase}
                                </p>
                              )}
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap dark:text-slate-400">
                              {tool.primaryLanguage ?? 'Swift'} ·{' '}
                              {formatCompactNumber(tool.stars ?? 0)} ★
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* Grounding Citations (for live Gemini-generated teardowns) */}
          {teardown.groundingSources.length > 0 && (
            <section className="space-y-2 border-t border-slate-200 pt-6 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Web Intelligence Sources (Google Search Grounding)
              </h3>
              <ul className="space-y-1 text-xs">
                {teardown.groundingSources.map((src) =>
                  isSafeHttpUrl(src.uri) ? (
                    <li key={src.uri}>
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {src.title}
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </section>
          )}

          {/* Opportunity Voter */}
          <section className="space-y-4 border-t border-slate-200 pt-8 dark:border-slate-800">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                {t.voteTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user
                  ? `Signed in as ${user.handle}`
                  : 'Sign in to cast your indie builder signal'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    type: 'worth_building',
                    label: t.voteWorth,
                    count: teardown.voteWorthBuilding,
                  },
                  {
                    type: 'too_crowded',
                    label: t.voteCrowded,
                    count: teardown.voteTooCrowded,
                  },
                  {
                    type: 'building_now',
                    label: t.voteBuilding,
                    count: teardown.voteBuildingNow,
                  },
                ] as const
              ).map((option) => {
                const active = userVote === option.type;
                return (
                  <button
                    key={option.type}
                    type="button"
                    disabled={voting}
                    aria-pressed={active}
                    onClick={() => handleVote(option.type)}
                    className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700'
                    }`}
                  >
                    <span className="text-xs font-semibold">{option.label}</span>
                    <span className="font-mono text-sm font-bold tabular-nums">
                      {option.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {actionError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {actionError}
              </p>
            )}
          </section>

          {/* Developer Discussion */}
          <section className="space-y-5 border-t border-slate-200 pt-8 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-slate-500" />
              <h2 className="text-base font-bold text-slate-950 dark:text-white">
                {t.discussionTitle} ({comments.length})
              </h2>
            </div>

            <form onSubmit={handleCommentSubmit} className="space-y-3">
              <label htmlFor="teardown-comment-input" className="sr-only">
                Share a teardown note or MVP idea
              </label>
              <textarea
                id="teardown-comment-input"
                rows={3}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder={
                  user
                    ? 'Share pricing experiments, API gotchas, or your angle on rebuilding this niche...'
                    : 'Sign in to join the developer discussion...'
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={commentSubmitting || (Boolean(user) && commentBody.trim().length < 3)}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Send className="h-3.5 w-3.5" />
                  {user ? 'Post Note' : 'Sign In to Comment'}
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {comments.length === 0 ? (
                <p className="p-5 text-sm text-slate-500 dark:text-slate-400">
                  No developer notes yet. Be the first to share a technical angle.
                </p>
              ) : (
                comments.map((cmt) => (
                  <div key={cmt.id} className="space-y-1.5 p-5">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {cmt.authorName}{' '}
                        <span className="font-mono font-normal text-slate-500">
                          {cmt.authorHandle}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">
                        {cmt.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {cmt.body}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>

          <EmbedBadge slug={teardown.slug} name={app.name} />
        </article>

        {/* Right Sticky Commercial Snapshot & TOC Sidebar */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24 lg:self-start">
          {tocHeadings.length > 0 && (
            <nav
              aria-label="Teardown sections"
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <List className="h-3.5 w-3.5" />
                In This Teardown
              </div>
              <ol className="space-y-2 text-xs">
                {tocHeadings.map((h) => (
                  <li key={h.id}>
                    <a
                      href={`#${h.id}`}
                      className="block leading-snug text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-950 dark:text-white">
              Commercial &amp; Build Snapshot
            </h2>
            <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Solo Difficulty</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {app.soloBuildDifficulty} / 10
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Est. MVP Window</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {app.estimatedMvpWeeks} weeks
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Backend Needed</dt>
                <dd className="font-medium text-slate-950 dark:text-white">
                  {app.backendDependency === 'local_only'
                    ? 'Local-Only ($0)'
                    : app.backendDependency === 'light_cloud'
                      ? 'Light Cloud'
                      : 'Heavy Backend'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Rating Volume</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-950 dark:text-white">
                  {app.averageRating.toFixed(1)} ★ ({formatCompactNumber(app.ratingCount)})
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Binary Size</dt>
                <dd className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {formatFileSize(app.fileSizeBytes)}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Target Persona
                </p>
                <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
                  {teardown.targetPersona}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Defensible Moat
                </p>
                <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-slate-400">
                  {teardown.moatType}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {isSafeHttpUrl(app.storeUrl) && (
                <a
                  href={app.storeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {app.platform === 'android'
                    ? 'Inspect on Google Play Store'
                    : 'Inspect on Apple App Store'}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              {app.platform === 'ios' && onRunLiveAudit && (
                <button
                  type="button"
                  onClick={() =>
                    onRunLiveAudit(app.storeId, verdict?.bestCountry ?? 'us')
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Run Live Gemini 1–2★ Review Audit
                </button>
              )}
            </div>
          </div>

          {/* Interactive Indie Hijack Unit Economics Calculator */}
          <IndieEconomicsCalculator
            locale={locale}
            appName={app.name}
            defaultPriceUsd={
              crossRegionPrices.find((p) => p.country === 'us' && p.price > 0)?.price ??
              6.99
            }
          />

          {crossRegionPrices.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-bold text-slate-950 dark:text-white">
                Cross-Region Chart Matrix
              </h2>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2">Market</th>
                    <th className="py-2">Rank</th>
                    <th className="py-2 text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums dark:divide-slate-800">
                  {crossRegionPrices.map((row) => (
                    <tr key={`${row.country}-${row.chartType}`}>
                      <td className="py-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                        {COUNTRY_META[row.country].code} ·{' '}
                        {COUNTRY_META[row.country].nameEn}
                      </td>
                      <td className="py-2 text-slate-700 dark:text-slate-300">
                        #{row.rank}
                      </td>
                      <td className="py-2 text-right font-semibold text-slate-900 dark:text-white">
                        {row.formattedPrice}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
