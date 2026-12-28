import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Newspaper,
  Quote,
  Search,
  Share2,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatAppHeadlinePrice } from '../lib/currency';
import { COPY, genreLabel } from '../lib/i18n';
import {
  downloadShareCard,
  renderAppMonetizationCard,
  renderPriceHeatmapCard,
  renderTcoComparisonCard,
  type RenderedShareCard,
} from '../lib/shareCard';
import {
  fetchTeardownViewsBatch,
  trackTeardownView,
  type ViewCounts,
  type ViewCountsDetailed,
} from '../lib/track';
import type {
  AppMeta,
  GlobalSnapshot,
  Locale,
  TeardownArticle,
  TeardownIndexItem,
  TagsPayload,
} from '../types';
import { AppIcon } from './AppIcon';

export interface TeardownsViewProps {
  items: TeardownIndexItem[];
  loadingIndex: boolean;
  activeSlug: string | null;
  snapshot: GlobalSnapshot;
  locale: Locale;
  tagsPayload?: TagsPayload | null;
  onSelectSlug: (slug: string | null) => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
}

// In-memory article cache keyed by slug so switching back to an already-read teardown is instant.
const articleCache = new Map<string, TeardownArticle>();

function formatWordCount(count: number, locale: Locale, unit: string): string {
  if (!Number.isFinite(count) || count <= 0) return '';
  if (locale === 'en' && count >= 1000) {
    return `${(count / 1000).toFixed(1)}k ${unit}`;
  }
  return `${count.toLocaleString()} ${unit}`;
}

const SUBSCRIBE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch {
      // ignore copy fallback errors
    }
    ta.remove();
  }
}

function buildFallbackAppMeta(meta: TeardownIndexItem): AppMeta {
  return {
    id: meta.appId || meta.slug,
    name: meta.appName || meta.title,
    developer: meta.developer || '',
    icon: '',
    screenshots: [],
    genreId: meta.genreId || '',
    genreName: meta.genreLabel || '',
    rating: null,
    ratingCount: 0,
    ratingDelta: null,
    sizeMb: null,
    version: '',
    releaseDate: '',
    updatedDate: meta.date || '',
    usPrice: 9.99,
    usFormattedPrice: '$9.99',
    storeUrl: meta.appId ? `https://apps.apple.com/us/app/id${meta.appId}` : '',
    description: meta.summary || '',
    hasLookup: false,
  };
}

type ShareCardKind = 'monetization_16_9' | 'monetization_4_5' | 'heatmap_3_4' | 'tco_1_1';

interface QuotePopoverState {
  text: string;
  top: number;
  left: number;
  placement: 'above' | 'below';
}

function computePrevNext(
  items: TeardownIndexItem[],
  activeSlug: string,
  categoryKey: string,
): {
  prev: { item: TeardownIndexItem; sameCategory: boolean } | null;
  next: { item: TeardownIndexItem; sameCategory: boolean } | null;
} {
  const byDateDesc = (a: TeardownIndexItem, b: TeardownIndexItem) =>
    b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug);

  const globalSorted = [...items].sort(byDateDesc);
  const sameCatSorted = categoryKey
    ? globalSorted.filter((i) => (i.genreId || i.genreLabel) === categoryKey)
    : [];

  let prev: { item: TeardownIndexItem; sameCategory: boolean } | null = null;
  let next: { item: TeardownIndexItem; sameCategory: boolean } | null = null;

  const catIdx = sameCatSorted.findIndex((i) => i.slug === activeSlug);
  if (catIdx >= 0) {
    if (catIdx > 0) prev = { item: sameCatSorted[catIdx - 1], sameCategory: true };
    if (catIdx < sameCatSorted.length - 1) next = { item: sameCatSorted[catIdx + 1], sameCategory: true };
  }

  const globalIdx = globalSorted.findIndex((i) => i.slug === activeSlug);
  if (!prev && globalIdx > 0) {
    const candidate = globalSorted[globalIdx - 1];
    if (candidate.slug !== next?.item.slug) {
      prev = { item: candidate, sameCategory: false };
    }
  }
  if (!next && globalIdx >= 0 && globalIdx < globalSorted.length - 1) {
    const candidate = globalSorted[globalIdx + 1];
    if (candidate.slug !== prev?.item.slug) {
      next = { item: candidate, sameCategory: false };
    }
  }

  // Edge fallback when globalIdx is at either boundary: fill missing slot with nearest distinct item
  if (!prev) {
    const fallback = globalSorted.find(
      (i) => i.slug !== activeSlug && i.slug !== next?.item.slug,
    );
    if (fallback && sameCatSorted.length > 1 && sameCatSorted.some((i) => i.slug === fallback.slug)) {
      prev = { item: fallback, sameCategory: true };
    }
  }
  if (!next) {
    const fallback = globalSorted.find(
      (i) => i.slug !== activeSlug && i.slug !== prev?.item.slug,
    );
    if (fallback && sameCatSorted.length > 1 && sameCatSorted.some((i) => i.slug === fallback.slug)) {
      next = { item: fallback, sameCategory: true };
    }
  }

  return { prev, next };
}

export function TeardownsView({
  items,
  loadingIndex,
  activeSlug,
  snapshot,
  locale,
  tagsPayload = null,
  onSelectSlug,
  onSelectApp,
}: TeardownsViewProps) {
  const t = COPY[locale];
  const [query, setQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [article, setArticle] = useState<TeardownArticle | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [viewCounts, setViewCounts] = useState<ViewCounts | null>(null);
  const [listViews, setListViews] = useState<Record<string, ViewCountsDetailed>>({});

  // Tag-contextual subscribe state (POST /api/subscribe)
  const [subEmail, setSubEmail] = useState('');
  const [subHoneypot, setSubHoneypot] = useState('');
  const [subStatus, setSubStatus] = useState<'idle' | 'submitting' | 'ok' | 'error' | 'rate_limited'>('idle');
  const [subMessage, setSubMessage] = useState('');

  // Share Card Exporter state
  const [sharePanelOpen, setSharePanelOpen] = useState(true);
  const [shareLoading, setShareLoading] = useState<ShareCardKind | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [activeCardKind, setActiveCardKind] = useState<ShareCardKind | null>(null);
  const [renderedCard, setRenderedCard] = useState<RenderedShareCard | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [tcoBuyOnce, setTcoBuyOnce] = useState('9.99');
  const [tcoMonthly, setTcoMonthly] = useState('4.99');
  const [tcoAnnual, setTcoAnnual] = useState('39.99');
  const sharePanelRef = useRef<HTMLElement | null>(null);

  // Floating selection quote bar state
  const proseRef = useRef<HTMLDivElement | null>(null);
  const [quotePopover, setQuotePopover] = useState<QuotePopoverState | null>(null);
  const [quoteCopied, setQuoteCopied] = useState(false);

  // Reset article-scoped interactive widgets whenever activeSlug changes
  useEffect(() => {
    setSubStatus('idle');
    setSubMessage('');
    setShareError(null);
    setRenderedCard(null);
    setActiveCardKind(null);
    setQuotePopover(null);
    setQuoteCopied(false);

    if (!activeSlug) return;
    const indexMeta = items.find((i) => i.slug === activeSlug) ?? null;
    const linked = indexMeta ? snapshot.apps[indexMeta.appId] ?? null : null;
    const realPrice = linked && linked.usPrice > 0 ? linked.usPrice : 9.99;
    setTcoBuyOnce(realPrice.toFixed(2));
    setTcoMonthly('4.99');
    setTcoAnnual('39.99');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlug]);

  // Also sync TCO buy-once default once article JSON finishes loading if indexMeta lacked appId
  useEffect(() => {
    if (!article?.appId) return;
    const linked = snapshot.apps[article.appId];
    if (linked && linked.usPrice > 0) {
      setTcoBuyOnce(linked.usPrice.toFixed(2));
    }
  }, [article?.appId, snapshot.apps]);

  // Manage object URL lifecycle for rendered PNG preview
  useEffect(() => {
    if (!renderedCard) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(renderedCard.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [renderedCard]);

  // Text selection floating quote bar inside `.teardown-prose`
  useEffect(() => {
    if (!activeSlug || !article) {
      setQuotePopover(null);
      return;
    }

    const updateSelection = () => {
      const container = proseRef.current;
      const sel = window.getSelection();
      if (!container || !sel || sel.isCollapsed || sel.rangeCount === 0) {
        setQuotePopover(null);
        return;
      }

      const rawText = sel.toString().replace(/\s+/g, ' ').trim();
      if (rawText.length < 12) {
        setQuotePopover(null);
        return;
      }

      const range = sel.getRangeAt(0);
      if (
        !container.contains(range.commonAncestorContainer) &&
        !container.contains(range.startContainer)
      ) {
        setQuotePopover(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setQuotePopover(null);
        return;
      }

      const minHalfWidth = 148;
      const centerX = rect.left + rect.width / 2;
      const clampedLeft = Math.max(
        minHalfWidth,
        Math.min(window.innerWidth - minHalfWidth, centerX),
      );
      const showBelow = rect.top < 72;
      const top = showBelow ? Math.min(window.innerHeight - 64, rect.bottom + 10) : Math.max(12, rect.top - 52);

      setQuotePopover({
        text: rawText.slice(0, 400),
        top,
        left: clampedLeft,
        placement: showBelow ? 'below' : 'above',
      });
    };

    const hidePopover = () => setQuotePopover(null);

    document.addEventListener('selectionchange', updateSelection);
    window.addEventListener('scroll', hidePopover, { passive: true });
    window.addEventListener('resize', hidePopover);
    return () => {
      document.removeEventListener('selectionchange', updateSelection);
      window.removeEventListener('scroll', hidePopover);
      window.removeEventListener('resize', hidePopover);
    };
  }, [activeSlug, article]);

  const tagLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const tag of tagsPayload?.tags ?? []) {
      map.set(tag.id, locale === 'zh' ? tag.labelZh : tag.labelEn);
    }
    return map;
  }, [tagsPayload, locale]);

  const resolveTagLabels = (slug: string): Array<{ id: string; label: string }> => {
    const ids = tagsPayload?.teardownTags?.[slug] ?? [];
    return ids.map((id) => ({ id, label: tagLabelById.get(id) ?? id }));
  };

  // Anonymous view counter for the open article (deduped per browser session).
  useEffect(() => {
    setViewCounts(null);
    if (!activeSlug) return;
    let cancelled = false;
    void trackTeardownView(activeSlug, (counts) => {
      if (!cancelled) setViewCounts(counts);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  // Batch counters for the list cards (one request for up to 50 slugs).
  useEffect(() => {
    if (activeSlug || items.length === 0) return;
    let cancelled = false;
    void fetchTeardownViewsBatch(items.map((i) => i.slug)).then((map) => {
      if (!cancelled) setListViews(map);
    });
    return () => {
      cancelled = true;
    };
  }, [items, activeSlug]);

  useEffect(() => {
    if (!activeSlug) {
      setArticle(null);
      setArticleError(null);
      setArticleLoading(false);
      return;
    }

    const cached = articleCache.get(activeSlug);
    if (cached) {
      setArticle(cached);
      setArticleError(null);
      setArticleLoading(false);
      window.scrollTo({ top: 0 });
      return;
    }

    let cancelled = false;
    setArticle(null);
    setArticleError(null);
    setArticleLoading(true);
    window.scrollTo({ top: 0 });

    fetch(`/data/teardowns/${encodeURIComponent(activeSlug)}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<TeardownArticle>;
      })
      .then((data) => {
        if (cancelled) return;
        articleCache.set(activeSlug, data);
        setArticle(data);
        setArticleLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setArticleError(err instanceof Error ? err.message : 'Network error');
        setArticleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSlug, retryToken]);

  const genres = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      const key = item.genreId || item.genreLabel;
      if (key && !map.has(key)) {
        map.set(key, genreLabel(item.genreId, locale, item.genreLabel));
      }
    }
    return [...map.entries()];
  }, [items, locale]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (genreFilter !== 'all') {
        const key = item.genreId || item.genreLabel;
        if (key !== genreFilter) return false;
      }
      if (!q) return true;
      return `${item.title} ${item.appName} ${item.developer} ${item.summary} ${item.genreLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, genreFilter]);

  if (activeSlug) {
    const indexMeta = items.find((i) => i.slug === activeSlug) ?? null;
    const displayMeta = article ?? indexMeta;
    const linkedApp = displayMeta ? snapshot.apps[displayMeta.appId] ?? null : null;
    const canonicalHref = `/teardown/${encodeURIComponent(activeSlug)}/`;
    const articleTags = resolveTagLabels(activeSlug);
    const myTags = new Set(articleTags.map((tag) => tag.id));
    const related = items
      .filter((i) => i.slug !== activeSlug)
      .map((item) => {
        const ids = tagsPayload?.teardownTags?.[item.slug] ?? item.tags ?? [];
        const shared = ids.reduce((n, id) => (myTags.has(id) ? n + 1 : n), 0);
        return { item, shared };
      })
      .sort(
        (a, b) =>
          b.shared - a.shared ||
          b.item.date.localeCompare(a.item.date) ||
          a.item.slug.localeCompare(b.item.slug),
      )
      .slice(0, 3)
      .map((entry) => entry.item);
    const tocItems = article?.toc ?? [];
    const quickRead = article?.quickRead ?? null;
    const appStoreHref = displayMeta?.appId ? `https://apps.apple.com/app/id${displayMeta.appId}` : '';
    const articleAbsoluteUrl = `https://paidapphunt.com/teardown/${encodeURIComponent(activeSlug)}/`;
    const categoryKey = displayMeta ? displayMeta.genreId || displayMeta.genreLabel : '';
    const categoryDisplay = displayMeta
      ? genreLabel(displayMeta.genreId, locale, displayMeta.genreLabel)
      : locale === 'zh'
        ? '全品类'
        : 'All';
    const { prev: prevItem, next: nextItem } = computePrevNext(items, activeSlug, categoryKey);
    const cardApp: AppMeta | null = linkedApp ?? (displayMeta ? buildFallbackAppMeta(displayMeta) : null);
    const cardSummaryBullets = quickRead
      ? [quickRead.pricing, quickRead.moat, quickRead.lessons?.[0] ?? ''].filter(Boolean)
      : undefined;

    const handleGenerateShareCard = async (kind: ShareCardKind) => {
      if (!cardApp) return;
      setSharePanelOpen(true);
      setShareError(null);
      setShareLoading(kind);
      setActiveCardKind(kind);
      try {
        let card: RenderedShareCard;
        if (kind === 'monetization_16_9') {
          card = await renderAppMonetizationCard(cardApp, snapshot, {
            aspect: '16:9',
            summaryBullets: cardSummaryBullets,
          });
        } else if (kind === 'monetization_4_5') {
          card = await renderAppMonetizationCard(cardApp, snapshot, {
            aspect: '4:5',
            summaryBullets: cardSummaryBullets,
          });
        } else if (kind === 'heatmap_3_4') {
          card = await renderPriceHeatmapCard(cardApp, snapshot);
        } else {
          const buyOnce = Number.parseFloat(tcoBuyOnce);
          const monthly = Number.parseFloat(tcoMonthly);
          const annualParsed = tcoAnnual.trim() ? Number.parseFloat(tcoAnnual) : undefined;
          card = await renderTcoComparisonCard({
            buyOncePrice: Number.isFinite(buyOnce) && buyOnce >= 0 ? buyOnce : cardApp.usPrice || 9.99,
            monthlySub: Number.isFinite(monthly) && monthly > 0 ? monthly : 4.99,
            annualSub:
              typeof annualParsed === 'number' && Number.isFinite(annualParsed) && annualParsed > 0
                ? annualParsed
                : undefined,
            appName: cardApp.name,
          });
        }
        setRenderedCard(card);
      } catch (err) {
        setShareError(
          err instanceof Error
            ? err.message
            : locale === 'zh'
              ? '生成图片失败，请重试。'
              : 'Failed to render share card.',
        );
      } finally {
        setShareLoading(null);
      }
    };

    const handleContextualSubscribe = async (e: React.FormEvent) => {
      e.preventDefault();
      if (subHoneypot.trim() !== '') {
        setSubStatus('ok');
        setSubMessage(locale === 'zh' ? '订阅请求已收到。' : 'Request received.');
        return;
      }

      const trimmed = subEmail.trim();
      if (!SUBSCRIBE_EMAIL_RE.test(trimmed)) {
        setSubStatus('error');
        setSubMessage(
          locale === 'zh' ? '请输入有效的邮箱地址。' : 'Please enter a valid email address.',
        );
        return;
      }

      setSubStatus('submitting');
      setSubMessage('');
      try {
        const res = await fetch('/api/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: trimmed,
            scope_type: 'category',
            scope_value: displayMeta?.genreId || 'all',
            website: subHoneypot,
          }),
        });

        let payload: { alreadySubscribed?: boolean; message?: string } = {};
        try {
          payload = (await res.json()) as { alreadySubscribed?: boolean; message?: string };
        } catch {
          payload = {};
        }

        if (res.status === 429) {
          setSubStatus('rate_limited');
          setSubMessage(
            locale === 'zh'
              ? '请求过于频繁（已触发限流），请稍后再试。'
              : 'Rate limited — too many requests. Please try again later.',
          );
          return;
        }

        if (res.status === 400) {
          setSubStatus('error');
          setSubMessage(
            payload.message ||
              (locale === 'zh'
                ? '邮箱或订阅分类格式无效，请检查后重试。'
                : 'Invalid email or subscription scope. Please check and retry.'),
          );
          return;
        }

        if (!res.ok) {
          setSubStatus('error');
          setSubMessage(
            locale === 'zh'
              ? `订阅服务暂时不可用（HTTP ${res.status}），请稍后重试。`
              : `Subscription service unavailable (HTTP ${res.status}). Please retry later.`,
          );
          return;
        }

        setSubStatus('ok');
        setSubMessage(
          payload.alreadySubscribed
            ? locale === 'zh'
              ? `你已订阅【${categoryDisplay}】频道，有价格变动与新拆解会第一时间送达。`
              : `You're already subscribed to ${categoryDisplay} alerts & digests.`
            : locale === 'zh'
              ? `订阅成功！我们将持续推送【${categoryDisplay}】价格变动与深度拆解周报。`
              : `Subscribed! You'll receive ${categoryDisplay} price alerts and teardown digests.`,
        );
        setSubEmail('');
      } catch {
        setSubStatus('error');
        setSubMessage(
          locale === 'zh'
            ? '网络异常，无法连接 /api/subscribe，请稍后再试。'
            : 'Network error reaching /api/subscribe. Please try again later.',
        );
      }
    };

    const handleCopyQuote = async () => {
      if (!quotePopover) return;
      const formatted = `“${quotePopover.text}”\n— 来源：PaidAppHunt (${articleAbsoluteUrl})`;
      await copyText(formatted);
      setQuoteCopied(true);
      window.setTimeout(() => setQuoteCopied(false), 1800);
    };

    const twitterIntentHref = quotePopover
      ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(
          `“${quotePopover.text.slice(0, 190)}${quotePopover.text.length > 190 ? '…' : ''}” — PaidAppHunt`,
        )}&url=${encodeURIComponent(articleAbsoluteUrl)}`
      : '#';

    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectSlug(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface)',
              color: 'var(--fg)',
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.teardownBack}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {article && cardApp && (
              <button
                type="button"
                onClick={() => {
                  setSharePanelOpen(true);
                  sharePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
                  background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
                  color: 'var(--accent)',
                }}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                {locale === 'zh' ? '导出分享图' : 'Share cards'}
              </button>
            )}
            <a
              href={canonicalHref}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-mono-num transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--surface)',
                color: 'var(--fg-muted)',
              }}
            >
              {t.teardownStaticUrl}: {canonicalHref}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
          <article
            className="rounded-2xl border p-5 sm:p-8 space-y-6 min-w-0"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
          >
            {/* Article Header */}
            {displayMeta && (
              <header className="space-y-4 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="rounded-md px-2 py-0.5 font-semibold"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {genreLabel(displayMeta.genreId, locale, displayMeta.genreLabel)}
                  </span>
                  {displayMeta.date && (
                    <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                      {displayMeta.date}
                    </span>
                  )}
                  {displayMeta.wordCount > 0 && (
                    <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                      · {formatWordCount(displayMeta.wordCount, locale, t.teardownWordUnit)}
                    </span>
                  )}
                  {viewCounts && (
                    <span
                      className="inline-flex items-center gap-1 font-mono-num"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      <Eye className="h-3 w-3" />
                      {locale === 'zh'
                        ? `阅读 ${viewCounts.total.toLocaleString()}`
                        : `${viewCounts.total.toLocaleString()} views`}
                      {viewCounts.today > 0
                        ? locale === 'zh'
                          ? ` · 今日 ${viewCounts.today}`
                          : ` · ${viewCounts.today} today`
                        : ''}
                    </span>
                  )}
                </div>

                <h1
                  className="text-xl sm:text-3xl font-bold tracking-tight leading-snug"
                  style={{ color: 'var(--fg)' }}
                >
                  {displayMeta.title}
                </h1>

                {displayMeta.summary && (
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    {displayMeta.summary}
                  </p>
                )}

                {articleTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag className="h-3 w-3" style={{ color: 'var(--fg-muted)' }} />
                    {articleTags.map((tag) => (
                      <a
                        key={tag.id}
                        href={`/search?tag=${encodeURIComponent(tag.id)}`}
                        className="rounded-full border px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                        style={{
                          borderColor: 'var(--border)',
                          background: 'var(--surface-muted)',
                          color: 'var(--fg-muted)',
                        }}
                      >
                        {tag.label}
                      </a>
                    ))}
                  </div>
                )}

                {/* Linked App Bar + pinned CTAs */}
                <div
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border p-3.5"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {linkedApp ? (
                      <AppIcon name={linkedApp.name} src={linkedApp.icon} size="md" />
                    ) : (
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                      >
                        <Newspaper className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold" style={{ color: 'var(--fg)' }}>
                        {linkedApp?.name || displayMeta.appName}
                      </div>
                      <div className="truncate text-xs" style={{ color: 'var(--fg-muted)' }}>
                        {linkedApp?.developer || displayMeta.developer}
                        {linkedApp?.usFormattedPrice ? ` · ${formatAppHeadlinePrice(linkedApp)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {appStoreHref && (
                      <a
                        href={appStoreHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold hover:opacity-85"
                        style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
                      >
                        Open in App Store ↗
                      </a>
                    )}
                    {displayMeta.appId && (
                      <a
                        href={`/app/${displayMeta.appId}/`}
                        onClick={(e) => {
                          if (linkedApp && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                            e.preventDefault();
                            onSelectApp(linkedApp, null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                        style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                      >
                        {locale === 'zh' ? '查看榜单/元数据 →' : 'View chart data →'}
                      </a>
                    )}
                  </div>
                </div>

                {/* 3-Minute Quick-Read Card (PAH-R07) */}
                {quickRead && (
                  <section
                    aria-label={locale === 'zh' ? '3 分钟速读卡' : '3-minute quick read'}
                    className="rounded-xl border p-4 space-y-3"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--cool) 35%, transparent)',
                      background: 'color-mix(in srgb, var(--cool) 6%, transparent)',
                    }}
                  >
                    <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--cool)' }}>
                      {locale === 'zh' ? '3 分钟速读卡' : '3-Minute Quick Read'}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs leading-relaxed">
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '定价策略' : 'Pricing'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.pricing}</p>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '核心打法 / 护城河' : 'Core Moat'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.moat}</p>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '3 条可抄经验' : '3 Key Lessons'}
                        </div>
                        <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--fg-muted)' }}>
                          {quickRead.lessons.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                        <div className="font-semibold mb-1" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '数据口径与抓取时间' : 'Data Scope & Snapshot'}
                        </div>
                        <p style={{ color: 'var(--fg-muted)' }}>{quickRead.dataScope}</p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Mobile collapsible TOC */}
                {tocItems.length > 0 && (
                  <details
                    className="lg:hidden rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                  >
                    <summary className="cursor-pointer font-semibold" style={{ color: 'var(--fg)' }}>
                      {locale === 'zh' ? `文章目录（${tocItems.length} 节）` : `Table of Contents (${tocItems.length})`}
                    </summary>
                    <ul className="mt-2 space-y-1.5 pl-1">
                      {tocItems.map((item) => (
                        <li key={item.id}>
                          <a href={`#${item.id}`} className="hover:underline" style={{ color: 'var(--cool)' }}>
                            {item.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </header>
            )}

            {/* Article Body */}
            {articleLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16">
                <div
                  className="h-7 w-7 animate-spin rounded-full border-2 border-t-transparent"
                  style={{ borderColor: 'var(--border-strong)', borderTopColor: 'var(--accent)' }}
                />
                <p className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                  {t.teardownLoading}
                </p>
              </div>
            ) : articleError ? (
              <div className="py-12 text-center space-y-4">
                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                  {t.teardownLoadError}
                </p>
                <p className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                  {articleError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetryToken((n) => n + 1)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {t.retry}
                  </button>
                  <a
                    href={canonicalHref}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                  >
                    {t.teardownStaticUrl}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ) : article ? (
              <>
                {/* Source trust: article.html is build-time pre-rendered from local content/teardowns/*.md
                    and served same-origin at /data/teardowns/<slug>.json (never arbitrary user HTML). */}
                <div
                  ref={proseRef}
                  className="teardown-prose"
                  dangerouslySetInnerHTML={{ __html: article.html }}
                />

                {/* Share Card Exporter Panel (PAH-F05) */}
                {cardApp && (
                  <section
                    ref={sharePanelRef}
                    aria-label={locale === 'zh' ? '分享图导出器' : 'Share card exporter'}
                    className="mt-8 rounded-2xl border overflow-hidden"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setSharePanelOpen((open) => !open)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer hover:opacity-90"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="text-xs sm:text-sm font-bold" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh' ? '一键生成分享图（PNG 高清带水印）' : 'Export Share Cards (HiDPI PNG)'}
                        </span>
                        <span
                          className="hidden sm:inline rounded-full px-2 py-0.5 text-[10px] font-mono-num"
                          style={{
                            background: 'color-mix(in srgb, var(--cool) 14%, transparent)',
                            color: 'var(--cool)',
                          }}
                        >
                          Canvas 2D · 2×
                        </span>
                      </div>
                      {sharePanelOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                      )}
                    </button>

                    {sharePanelOpen && (
                      <div className="border-t px-4 py-4 space-y-4" style={{ borderColor: 'var(--border)' }}>
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              {
                                kind: 'monetization_16_9',
                                label: locale === 'zh' ? '变现解剖单图 (16:9)' : 'Monetization Card (16:9)',
                              },
                              {
                                kind: 'monetization_4_5',
                                label: locale === 'zh' ? '变现解剖单图 (4:5)' : 'Monetization Card (4:5)',
                              },
                              {
                                kind: 'heatmap_3_4',
                                label: locale === 'zh' ? '40 国价格热力图 (3:4)' : '40-Market Heatmap (3:4)',
                              },
                              {
                                kind: 'tco_1_1',
                                label: locale === 'zh' ? '买断 vs 订阅 3 年成本图 (1:1)' : 'Buy-Once vs Sub 3-Yr TCO (1:1)',
                              },
                            ] as Array<{ kind: ShareCardKind; label: string }>
                          ).map((btn) => {
                            const active = activeCardKind === btn.kind;
                            const loading = shareLoading === btn.kind;
                            return (
                              <button
                                key={btn.kind}
                                type="button"
                                disabled={shareLoading !== null}
                                onClick={() => void handleGenerateShareCard(btn.kind)}
                                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                                style={{
                                  borderColor: active ? 'var(--accent)' : 'var(--border-strong)',
                                  background: active
                                    ? 'color-mix(in srgb, var(--accent) 16%, var(--surface-solid))'
                                    : 'var(--surface-solid)',
                                  color: active ? 'var(--accent)' : 'var(--fg)',
                                }}
                              >
                                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                                {loading ? (locale === 'zh' ? '渲染中…' : 'Rendering…') : btn.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Editable TCO assumptions */}
                        <div className="flex flex-wrap items-end gap-3 text-[11px]">
                          <label className="space-y-1">
                            <span className="block" style={{ color: 'var(--fg-muted)' }}>
                              {locale === 'zh' ? '买断价 (USD)' : 'Buy-once (USD)'}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={tcoBuyOnce}
                              onChange={(e) => setTcoBuyOnce(e.target.value)}
                              className="w-24 rounded-lg border px-2 py-1 text-xs font-mono-num outline-none"
                              style={{
                                borderColor: 'var(--border-strong)',
                                background: 'var(--surface-solid)',
                                color: 'var(--fg)',
                              }}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block" style={{ color: 'var(--fg-muted)' }}>
                              {locale === 'zh' ? '月订阅 (USD/月)' : 'Monthly sub ($/mo)'}
                            </span>
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={tcoMonthly}
                              onChange={(e) => setTcoMonthly(e.target.value)}
                              className="w-24 rounded-lg border px-2 py-1 text-xs font-mono-num outline-none"
                              style={{
                                borderColor: 'var(--border-strong)',
                                background: 'var(--surface-solid)',
                                color: 'var(--fg)',
                              }}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="block" style={{ color: 'var(--fg-muted)' }}>
                              {locale === 'zh' ? '年订阅（可选 USD/年）' : 'Annual sub (opt $/yr)'}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={tcoAnnual}
                              onChange={(e) => setTcoAnnual(e.target.value)}
                              placeholder="39.99"
                              className="w-28 rounded-lg border px-2 py-1 text-xs font-mono-num outline-none"
                              style={{
                                borderColor: 'var(--border-strong)',
                                background: 'var(--surface-solid)',
                                color: 'var(--fg)',
                              }}
                            />
                          </label>
                          <span className="pb-1.5" style={{ color: 'var(--fg-muted)' }}>
                            {locale === 'zh'
                              ? '底部自动带 paidapphunt.com | 全球付费 App 拆解 水印'
                              : 'Watermarked: paidapphunt.com | 全球付费 App 拆解'}
                          </span>
                        </div>

                        {shareError && (
                          <p className="text-xs" style={{ color: 'var(--bad)' }}>
                            {shareError}
                          </p>
                        )}

                        {/* Live Inline Preview */}
                        {renderedCard && previewUrl && (
                          <div
                            className="rounded-xl border p-3.5 space-y-3"
                            style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)' }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                                {renderedCard.filename} · {renderedCard.width}×{renderedCard.height}px ·{' '}
                                {formatBytes(renderedCard.blob.size)}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => downloadShareCard(renderedCard)}
                                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer hover:opacity-90"
                                  style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  {locale === 'zh' ? '立即下载 PNG' : 'Download PNG'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenderedCard(null)}
                                  aria-label={locale === 'zh' ? '关闭预览' : 'Close preview'}
                                  className="inline-flex items-center justify-center rounded-lg border p-1.5 cursor-pointer hover:opacity-80"
                                  style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="flex justify-center rounded-lg overflow-hidden bg-slate-950/60 p-2">
                              <img
                                src={previewUrl}
                                alt={renderedCard.filename}
                                className="max-h-[520px] w-auto rounded-lg object-contain shadow-lg"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* Tag-Contextual Subscribe Box (PAH-F03) */}
                {displayMeta && (
                  <section
                    aria-label={locale === 'zh' ? '品类订阅' : 'Category subscription'}
                    className="mt-6 rounded-2xl border p-5 space-y-3"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--cool) 35%, transparent)',
                      background: 'color-mix(in srgb, var(--cool) 6%, var(--surface-solid))',
                    }}
                  >
                    <div className="flex items-start gap-2.5">
                      <Bell className="h-4 w-4 mt-0.5 shrink-0" style={{ color: 'var(--cool)' }} />
                      <div className="space-y-1">
                        <h2 className="text-sm font-bold" style={{ color: 'var(--fg)' }}>
                          {locale === 'zh'
                            ? `订阅【${categoryDisplay}】价格变动与拆解周报`
                            : `Subscribe to ${categoryDisplay} price alerts & teardowns`}
                        </h2>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                          {locale === 'zh'
                            ? `每周精选【${categoryDisplay}】赛道的跨国调价异动、新上榜高潜应用与万字拆解，无广告随时退订。`
                            : `Weekly curated ${categoryDisplay} price changes, breakout paid apps, and deep teardowns. Zero spam, unsubscribe anytime.`}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleContextualSubscribe} noValidate className="space-y-2">
                      <input
                        type="text"
                        name="website"
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        value={subHoneypot}
                        onChange={(e) => setSubHoneypot(e.target.value)}
                        className="hidden"
                      />
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="email"
                          name="email"
                          value={subEmail}
                          onChange={(e) => {
                            setSubEmail(e.target.value);
                            if (subStatus !== 'idle') setSubStatus('idle');
                          }}
                          placeholder="you@example.com"
                          className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none"
                          style={{
                            borderColor:
                              subStatus === 'error' || subStatus === 'rate_limited'
                                ? 'var(--bad)'
                                : 'var(--border-strong)',
                            background: 'var(--surface-solid)',
                            color: 'var(--fg)',
                          }}
                        />
                        <button
                          type="submit"
                          disabled={subStatus === 'submitting'}
                          className="shrink-0 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                          style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                        >
                          {subStatus === 'submitting'
                            ? locale === 'zh'
                              ? '订阅中…'
                              : 'Subscribing…'
                            : locale === 'zh'
                              ? '免费订阅该品类'
                              : 'Subscribe'}
                        </button>
                      </div>
                      {subMessage && (
                        <p
                          role="status"
                          className="text-xs"
                          style={{
                            color:
                              subStatus === 'ok'
                                ? 'var(--good)'
                                : subStatus === 'rate_limited'
                                  ? 'var(--hot)'
                                  : 'var(--bad)',
                          }}
                        >
                          {subMessage}
                        </p>
                      )}
                    </form>
                  </section>
                )}

                {/* Prev / Next Article Navigation (same-category prioritized) */}
                {(prevItem || nextItem) && (
                  <nav
                    aria-label={locale === 'zh' ? '上一篇 / 下一篇拆解' : 'Previous and next teardown'}
                    className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t pt-6"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    {prevItem ? (
                      <button
                        type="button"
                        onClick={() => onSelectSlug(prevItem.item.slug)}
                        className="group flex flex-col gap-1.5 rounded-2xl border p-4 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                          <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                          <span>{locale === 'zh' ? '上一篇' : 'Previous'}</span>
                          {prevItem.sameCategory && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px]"
                              style={{
                                background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                                color: 'var(--accent)',
                              }}
                            >
                              {locale === 'zh' ? '同分类' : 'Same category'}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold leading-snug line-clamp-2" style={{ color: 'var(--fg)' }}>
                          {prevItem.item.title}
                        </div>
                        <div className="text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                          {prevItem.item.appName} · {prevItem.item.date}
                        </div>
                      </button>
                    ) : (
                      <div className="hidden sm:block" />
                    )}

                    {nextItem ? (
                      <button
                        type="button"
                        onClick={() => onSelectSlug(nextItem.item.slug)}
                        className="group flex flex-col items-end gap-1.5 rounded-2xl border p-4 text-right cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                          {nextItem.sameCategory && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px]"
                              style={{
                                background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                                color: 'var(--accent)',
                              }}
                            >
                              {locale === 'zh' ? '同分类' : 'Same category'}
                            </span>
                          )}
                          <span>{locale === 'zh' ? '下一篇' : 'Next'}</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </div>
                        <div className="text-sm font-bold leading-snug line-clamp-2" style={{ color: 'var(--fg)' }}>
                          {nextItem.item.title}
                        </div>
                        <div className="text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                          {nextItem.item.appName} · {nextItem.item.date}
                        </div>
                      </button>
                    ) : (
                      <div className="hidden sm:block" />
                    )}
                  </nav>
                )}
              </>
            ) : null}
          </article>

          {/* Desktop Sticky TOC Sidebar (PAH-R07) */}
          {tocItems.length > 0 && (
            <aside
              aria-label={locale === 'zh' ? '章节目录' : 'Table of contents'}
              className="hidden lg:block sticky top-20 rounded-2xl border p-4 space-y-2.5 text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
            >
              <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                {locale === 'zh' ? '目录' : 'Contents'}
              </div>
              <nav className="space-y-1.5">
                {tocItems.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block leading-snug hover:underline"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </aside>
          )}
        </div>

        {/* Bottom Actions + Related Teardowns */}
        {related.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              {t.teardownRelated}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {related.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => onSelectSlug(item.slug)}
                  className="flex flex-col justify-between gap-2 rounded-2xl border p-4 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-mono-num" style={{ color: 'var(--accent)' }}>
                      {genreLabel(item.genreId, locale, item.genreLabel)}
                    </div>
                    <div className="text-xs font-bold leading-snug line-clamp-2" style={{ color: 'var(--fg)' }}>
                      {item.title}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {item.appName} · {item.date}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Floating Quote Selection Bar */}
        {quotePopover && (
          <div
            role="toolbar"
            aria-label={locale === 'zh' ? '划词金句分享' : 'Quote share toolbar'}
            className="fixed z-50 flex items-center gap-1 rounded-xl border px-1.5 py-1 shadow-xl"
            style={{
              top: `${quotePopover.top}px`,
              left: `${quotePopover.left}px`,
              transform: 'translateX(-50%)',
              borderColor: 'var(--border-strong)',
              background: 'var(--surface-solid)',
            }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCopyQuote()}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap hover:opacity-90"
              style={{
                background: quoteCopied
                  ? 'color-mix(in srgb, var(--good) 18%, transparent)'
                  : 'color-mix(in srgb, var(--accent) 16%, transparent)',
                color: quoteCopied ? 'var(--good)' : 'var(--accent)',
              }}
            >
              {quoteCopied ? <Check className="h-3.5 w-3.5" /> : <Quote className="h-3.5 w-3.5" />}
              {quoteCopied
                ? locale === 'zh'
                  ? '已复制金句'
                  : 'Copied!'
                : locale === 'zh'
                  ? '复制带链接金句'
                  : 'Copy quote + link'}
            </button>
            <a
              href={twitterIntentHref}
              target="_blank"
              rel="noopener noreferrer"
              onMouseDown={(e) => e.preventDefault()}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap hover:opacity-85"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <Share2 className="h-3.5 w-3.5" />
              {locale === 'zh' ? '分享至 X' : 'Share on X'}
            </a>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Header */}
      <div
        className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.teardownTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownSubtitle}
          </p>
        </div>
        <div className="text-xs font-mono-num" style={{ color: 'var(--fg-muted)' }}>
          {filteredItems.length} / {items.length}
        </div>
      </div>

      {/* Search & Genre Filter */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGenreFilter('all')}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{
              borderColor: genreFilter === 'all' ? 'var(--accent)' : 'var(--border)',
              background: genreFilter === 'all' ? 'var(--accent)' : 'var(--surface-solid)',
              color: genreFilter === 'all' ? 'var(--accent-fg)' : 'var(--fg-muted)',
            }}
          >
            {t.teardownAllGenres}
          </button>
          {genres.map(([key, label]) => {
            const active = genreFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setGenreFilter(key)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  background: active ? 'var(--accent)' : 'var(--surface-solid)',
                  color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--fg-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.teardownSearchPlaceholder}
            className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs outline-none"
            style={{
              borderColor: 'var(--border)',
              background: 'var(--surface-solid)',
              color: 'var(--fg)',
            }}
          />
        </div>
      </div>

      {/* Article Cards */}
      {loadingIndex ? (
        <div
          className="rounded-2xl border p-14 text-center space-y-3"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <div
            className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-t-transparent"
            style={{ borderColor: 'var(--border-strong)', borderTopColor: 'var(--accent)' }}
          />
          <p className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownLoading}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          className="rounded-2xl border p-14 text-center space-y-3"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <Newspaper className="mx-auto h-7 w-7 opacity-40" />
          <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.teardownEmpty}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const linkedApp = snapshot.apps[item.appId] ?? null;
            const cardTags = resolveTagLabels(item.slug);
            const views = listViews[item.slug]?.total ?? 0;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => onSelectSlug(item.slug)}
                className="group flex flex-col justify-between gap-4 rounded-2xl border p-5 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {linkedApp ? (
                        <AppIcon name={linkedApp.name} src={linkedApp.icon} size="sm" />
                      ) : (
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                          style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                        >
                          <Newspaper className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                          {item.appName}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                          {item.developer}
                        </div>
                      </div>
                    </div>

                    <span
                      className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                        color: 'var(--accent)',
                      }}
                    >
                      {genreLabel(item.genreId, locale, item.genreLabel)}
                    </span>
                  </div>

                  <h2
                    className="text-base font-bold leading-snug line-clamp-2"
                    style={{ color: 'var(--fg)' }}
                  >
                    {item.title}
                  </h2>

                  {item.summary && (
                    <p
                      className="text-xs leading-relaxed line-clamp-3"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      {item.summary}
                    </p>
                  )}

                  {cardTags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {cardTags.slice(0, 3).map((tag) => (
                        <span
                          key={tag.id}
                          className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--surface-muted)',
                            color: 'var(--fg-muted)',
                          }}
                        >
                          {tag.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="flex items-center justify-between gap-2 border-t pt-3 text-xs"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {item.date}
                    {item.wordCount > 0
                      ? ` · ${formatWordCount(item.wordCount, locale, t.teardownWordUnit)}`
                      : ''}
                    {views > 0
                      ? locale === 'zh'
                        ? ` · 阅读 ${views.toLocaleString()}`
                        : ` · ${views.toLocaleString()} views`
                      : ''}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 font-semibold whitespace-nowrap"
                    style={{ color: 'var(--accent)' }}
                  >
                    {t.teardownOpenArticle}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
