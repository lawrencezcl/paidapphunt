import { BookOpen, Globe, Search, SlidersHorizontal, Star, Tag, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCompactNumber } from '../lib/analytics';
import { formatAppHeadlinePrice, formatLocalPrice } from '../lib/currency';
import {
  searchFulltext,
  type FulltextIndexPayload,
  type FulltextMatchedField,
  type TextSegment,
} from '../lib/fulltext';
import { genreLabel } from '../lib/i18n';
import {
  loadFulltextIndex,
  loadSearchData,
  searchCatalog,
  type AppHit,
  type PriceBand,
  type RatingFilter,
  type SearchData,
  type SearchSort,
} from '../lib/searchEngine';
import { logSearch, logSearchClick, type SearchClickKind } from '../lib/track';
import type { AppMeta, GlobalSnapshot, Locale, TagMeta } from '../types';
import { AppIcon } from './AppIcon';

export interface SearchViewProps {
  snapshot: GlobalSnapshot;
  locale: Locale;
  initialQuery?: string;
  initialTag?: string;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
  onPickCountry: (countryKey: string) => void;
  onOpenTeardown: (slug: string) => void;
  onGoGlobe: () => void;
}

const PASSIVE_PAGE_SIZE = 8;

const PAGE_SIZE = 30;
const COLLAPSED_PER_GROUP = 6;
const GROUP_ORDER: Array<TagMeta['group']> = ['genre', 'topic', 'price', 'reach', 'quality', 'feature'];

const GROUP_LABELS: Record<TagMeta['group'], { zh: string; en: string }> = {
  genre: { zh: '分类', en: 'Category' },
  topic: { zh: '拆解主题', en: 'Teardown Topics' },
  price: { zh: '价格带', en: 'Price Band' },
  reach: { zh: '跨国足迹', en: 'Reach' },
  quality: { zh: '口碑机会', en: 'Opportunity' },
  feature: { zh: '功能', en: 'Features' },
};

const MATCHED_FIELD_LABELS: Record<Locale, Record<FulltextMatchedField, string>> = {
  zh: {
    title: '标题',
    app: '应用',
    developer: '开发者',
    tag: '标签',
    summary: '摘要',
    heading: '章节',
    body: '正文',
  },
  en: {
    title: 'Title',
    app: 'App',
    developer: 'Developer',
    tag: 'Tag',
    summary: 'Summary',
    heading: 'Heading',
    body: 'Body',
  },
};

const TEXT = {
  zh: {
    title: '全站搜索与标签筛选',
    placeholder: '搜索应用名、开发者、ID、标签，或拆解正文关键词（如 代理 / 笔记 / 买断 / 留存）…',
    clear: '清空',
    resetFilters: '重置筛选',
    goGlobe: '返回地球仪',
    teardownsTitle: '深度拆解文章',
    fulltextTitle: '拆解文章全文检索',
    fulltextEmpty: '没有匹配的拆解文章。可尝试更短的关键词，或移除部分拆解主题标签。',
    matchedPrefix: '命中',
    countriesTitle: '国家 / 地区',
    appsTitle: '应用结果',
    appsUnit: '款',
    articlesUnit: '篇',
    marketsUnit: '国',
    priceAll: '全部价格',
    priceFree: '免费 ($0)',
    priceUnder3: '$0.01 – $2.99',
    price3to10: '$3 – $9.99',
    price10to25: '$10 – $24.99',
    price25plus: '$25+',
    ratingAll: '全部评分',
    ratingHigh: '高分 ≥4.5★',
    ratingGap: '机会 ≤3.8★',
    ratingUnrated: '暂无评分',
    sortRelevance: '按相关度',
    sortReach: '按跨国覆盖',
    sortRating: '按评分高低',
    sortPriceDesc: '价格从高到低',
    sortPriceAsc: '价格从低到高',
    unrated: '暂无评分',
    pending: '待抓取',
    free: '免费',
    moreTags: '展开更多标签',
    lessTags: '收起标签',
    loadMore: '加载更多',
    remainingPrefix: '剩余',
    empty: '未找到匹配的应用、国家或拆解文章，请放宽关键词或移除部分标签筛选。',
    emptyAppsOnly: '没有匹配的应用；上方为命中的标签与拆解文章结果。',
    teardownBadge: '拆解',
    colApp: '应用与标签',
    colPrice: '当地 / 美国定价',
    colReach: '覆盖',
    colRating: '评分',
    tagsHeading: '按标签筛选（多选取交集）',
    wordsUnit: '字',
    bestRankPrefix: '最高 #',
    quickSuggestLabel: '试试热门主题或直达静态索引：',
    paywallLink: 'Paywall 索引',
    pppLink: 'PPP 定价器',
    rankingsLink: 'Top 500 榜单',
  },
  en: {
    title: 'Search & Tag Explorer',
    placeholder: 'Search apps, developers, IDs, tags, or teardown article text (e.g. proxy, notes, buyout, retention)…',
    clear: 'Clear',
    resetFilters: 'Reset filters',
    goGlobe: 'Back to globe',
    teardownsTitle: 'Teardown Articles',
    fulltextTitle: 'Teardown full-text results',
    fulltextEmpty: 'No matching teardown articles. Try shorter keywords or remove a topic tag filter.',
    matchedPrefix: 'Matched in',
    countriesTitle: 'Markets',
    appsTitle: 'App Results',
    appsUnit: 'apps',
    articlesUnit: 'articles',
    marketsUnit: 'markets',
    priceAll: 'All prices',
    priceFree: 'Free ($0)',
    priceUnder3: '$0.01 – $2.99',
    price3to10: '$3 – $9.99',
    price10to25: '$10 – $24.99',
    price25plus: '$25+',
    ratingAll: 'All ratings',
    ratingHigh: 'High ≥4.5★',
    ratingGap: 'Gap ≤3.8★',
    ratingUnrated: 'Unrated',
    sortRelevance: 'Sort: Relevance',
    sortReach: 'Sort: Country reach',
    sortRating: 'Sort: Highest rating',
    sortPriceDesc: 'Price: High to low',
    sortPriceAsc: 'Price: Low to high',
    unrated: 'Unrated',
    pending: 'Pending',
    free: 'Free',
    moreTags: 'More tags',
    lessTags: 'Show fewer tags',
    loadMore: 'Load more',
    remainingPrefix: 'left:',
    empty: 'No matching apps, markets, or teardowns. Try broadening your query or removing a tag filter.',
    emptyAppsOnly: 'No matching apps — see the matched tags and teardown articles above.',
    teardownBadge: 'Teardown',
    colApp: 'App & Tags',
    colPrice: 'Local / US Price',
    colReach: 'Reach',
    colRating: 'Rating',
    tagsHeading: 'Filter by tags (AND logic)',
    wordsUnit: 'w',
    bestRankPrefix: 'Best #',
    quickSuggestLabel: 'Try a popular topic or jump to a static hub:',
    paywallLink: 'Paywall Index',
    pppLink: 'PPP Calculator',
    rankingsLink: 'Top 500 Rankings',
  },
} as const;

function Segments({ parts }: { parts: TextSegment[] }) {
  return (
    <>
      {parts.map((seg, idx) =>
        seg.m ? (
          <mark
            key={idx}
            style={{
              background: 'color-mix(in srgb, var(--accent) 24%, transparent)',
              color: 'inherit',
              borderRadius: 3,
              padding: '0 2px',
            }}
          >
            {seg.t}
          </mark>
        ) : (
          <span key={idx}>{seg.t}</span>
        ),
      )}
    </>
  );
}

export function SearchView({
  snapshot,
  locale,
  initialQuery = '',
  initialTag,
  onSelectApp,
  onPickCountry,
  onOpenTeardown,
  onGoGlobe,
}: SearchViewProps) {
  const t = TEXT[locale];
  const [searchData, setSearchData] = useState<SearchData | null>(null);
  const articleCount = searchData?.teardowns.length ?? 0;
  const [query, setQuery] = useState(initialQuery);
  const [activeTags, setActiveTags] = useState<string[]>(() => (initialTag ? [initialTag] : []));
  const [priceBand, setPriceBand] = useState<PriceBand>('all');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');
  const [sort, setSort] = useState<SearchSort>('relevance');
  const [showAllTags, setShowAllTags] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [fulltext, setFulltext] = useState<FulltextIndexPayload | null>(null);
  const searchIdRef = useRef<number | null>(null);
  const loggedQueryRef = useRef('');

  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;

  useEffect(() => {
    let active = true;
    loadSearchData().then((loaded) => {
      if (active) setSearchData(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  // Defer the multi-megabyte full-text body index until the visitor actually enters a text query.
  useEffect(() => {
    if (!hasQuery || fulltext) return;
    let active = true;
    loadFulltextIndex().then((loaded) => {
      if (active) setFulltext(loaded);
    });
    return () => {
      active = false;
    };
  }, [hasQuery, fulltext]);

  useEffect(() => {
    setQuery(initialQuery);
    setVisibleCount(PAGE_SIZE);
  }, [initialQuery]);

  useEffect(() => {
    setActiveTags(initialTag ? [initialTag] : []);
    setVisibleCount(PAGE_SIZE);
  }, [initialTag]);

  const tagById = useMemo(() => {
    const map = new Map<string, TagMeta>();
    for (const tag of searchData?.tags?.tags ?? []) map.set(tag.id, tag);
    return map;
  }, [searchData]);

  const groupedTags = useMemo(() => {
    const tags = searchData?.tags?.tags ?? [];
    const buckets = new Map<TagMeta['group'], TagMeta[]>();
    for (const g of GROUP_ORDER) buckets.set(g, []);
    for (const tag of tags) {
      if (tag.id === 'quality-pending') continue;
      const chipCount = tag.group === 'topic' ? (tag.articleCount ?? 0) : tag.count;
      if (chipCount <= 0) continue;
      const list = buckets.get(tag.group) ?? buckets.get('feature')!;
      list.push(tag);
    }
    let hiddenCount = 0;
    const rows = GROUP_ORDER.map((group) => {
      const sorted = (buckets.get(group) ?? []).sort(
        (a, b) => b.count - a.count || (b.articleCount ?? 0) - (a.articleCount ?? 0),
      );
      if (sorted.length > COLLAPSED_PER_GROUP) hiddenCount += sorted.length - COLLAPSED_PER_GROUP;
      return { group, tags: sorted };
    }).filter((row) => row.tags.length > 0);
    return { rows, hiddenCount };
  }, [searchData]);

  const results = useMemo(
    () =>
      searchCatalog(snapshot, searchData, {
        query,
        locale,
        activeTags,
        priceBand,
        ratingFilter,
        sort,
        countryLimit: 12,
        teardownLimit: activeTags.length > 0 || query.trim().length > 0 ? 20 : PASSIVE_PAGE_SIZE,
        tagLimit: 16,
      }),
    [snapshot, searchData, query, locale, activeTags, priceBand, ratingFilter, sort],
  );

  // Tag ids that exist somewhere in the teardown corpus (genre / feature / topic).
  const articleTagUniverse = useMemo(() => {
    const set = new Set<string>();
    const payload = searchData?.tags;
    if (payload?.teardownInverted) {
      for (const id of Object.keys(payload.teardownInverted)) set.add(id);
    }
    if (payload?.teardownTags) {
      for (const ids of Object.values(payload.teardownTags)) {
        for (const id of ids) set.add(id);
      }
    }
    return set;
  }, [searchData]);

  // App-only facets (price bands, reach, rating tiers) do not constrain articles;
  // only tags that actually exist on articles are applied as AND filters.
  const activeArticleTags = useMemo(
    () => activeTags.filter((id) => articleTagUniverse.has(id)),
    [activeTags, articleTagUniverse],
  );

  const hasArticleFilter = activeArticleTags.length > 0;
  const hasFilters = activeTags.length > 0 || priceBand !== 'all' || ratingFilter !== 'all';

  const fulltextResult = useMemo(() => {
    if (!fulltext || !hasQuery) return null;
    const ql = trimmedQuery.toLowerCase();
    const queryMatchedTagIds = new Set<string>();
    for (const tag of searchData?.tags?.tags ?? []) {
      if (`${tag.id} ${tag.labelZh} ${tag.labelEn}`.toLowerCase().includes(ql)) {
        queryMatchedTagIds.add(tag.id);
      }
    }
    return searchFulltext(fulltext, trimmedQuery, {
      tags: activeArticleTags,
      queryMatchedTagIds,
      sort: 'relevance',
      limit: 20,
    });
  }, [fulltext, trimmedQuery, hasQuery, activeArticleTags, searchData]);

  const ftReady = Boolean(fulltextResult);
  const showFulltext = ftReady;
  const showLegacyTeardowns =
    !ftReady &&
    (hasQuery ? results.teardowns.length > 0 : hasArticleFilter || !hasFilters);

  const totalResults =
    results.totalAppsMatched +
    (fulltextResult ? fulltextResult.total : showLegacyTeardowns ? results.totalTeardownsMatched : 0) +
    results.countries.length +
    results.tags.length;

  // Debounced search logging (after the first 800 ms of typing pause), used for
  // keyword analytics on /analytics/. Attribution id feeds click logging below.
  useEffect(() => {
    if (trimmedQuery.length < 2) {
      loggedQueryRef.current = '';
      searchIdRef.current = null;
      return;
    }
    if (trimmedQuery !== loggedQueryRef.current) searchIdRef.current = null;
    if (trimmedQuery === loggedQueryRef.current) return;
    if (!searchData || !fulltext) return;
    const timer = window.setTimeout(() => {
      if (trimmedQuery === loggedQueryRef.current) return;
      loggedQueryRef.current = trimmedQuery;
      void logSearch(trimmedQuery, totalResults, 'search').then((id) => {
        if (id && loggedQueryRef.current === trimmedQuery) searchIdRef.current = id;
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery, searchData, fulltext, totalResults]);

  const trackClick = (kind: SearchClickKind, targetId: string) => {
    if (!trimmedQuery || !targetId) return;
    void logSearchClick({
      searchId: searchIdRef.current,
      query: trimmedQuery,
      kind,
      targetId,
    });
  };

  const showCountries = hasQuery && results.countries.length > 0;
  const visibleApps = results.apps.slice(0, visibleCount);
  const remainingApps = Math.max(0, results.totalAppsMatched - visibleApps.length);

  const toggleTag = (tagId: string) => {
    const exists = activeTags.includes(tagId);
    if (!exists) trackClick('tag', tagId);
    setActiveTags(exists ? activeTags.filter((id) => id !== tagId) : [...activeTags, tagId]);
    setVisibleCount(PAGE_SIZE);
  };

  const resetAll = () => {
    setQuery('');
    setActiveTags([]);
    setPriceBand('all');
    setRatingFilter('all');
    setSort('relevance');
    setVisibleCount(PAGE_SIZE);
  };

  const renderRating = (hit: AppHit) => {
    if (hit.ratingStatus === 'rated' && hit.app.rating !== null) {
      return (
        <span className="inline-flex items-center gap-1 font-mono-num">
          <Star
            className="h-3 w-3 fill-current"
            style={{ color: hit.app.rating <= 3.8 ? 'var(--hot)' : 'var(--accent)' }}
          />
          <span>{hit.app.rating.toFixed(1)}</span>
          <span className="opacity-55">({formatCompactNumber(hit.app.ratingCount)})</span>
        </span>
      );
    }
    if (hit.ratingStatus === 'unrated') {
      return (
        <span
          className="inline-block rounded-md px-1.5 py-0.5 text-[11px]"
          style={{ background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
        >
          {t.unrated}
        </span>
      );
    }
    return (
      <span
        className="inline-block rounded-md border border-dashed px-1.5 py-0.5 text-[11px]"
        style={{ borderColor: 'var(--border-strong)', color: 'var(--fg-muted)' }}
      >
        {t.pending}
      </span>
    );
  };

  const renderPrice = (hit: AppHit) => {
    const headline = formatAppHeadlinePrice(hit.app);
    const localCur = hit.countryKey ? snapshot.markets[hit.countryKey]?.cur : undefined;
    const localFmt = hit.localPriceLabel ? formatLocalPrice(hit.localPriceLabel, localCur) : '';
    if (hit.usPrice === 0 && (!localFmt || localFmt === 'Free' || localFmt === '$0.00')) {
      return <span style={{ color: 'var(--good)' }}>{t.free}</span>;
    }
    const usLabel = hit.usPrice > 0 ? `$${hit.usPrice.toFixed(2)}` : t.free;
    const showLocal = Boolean(localFmt && localFmt !== usLabel && localFmt !== headline);
    return (
      <div className="flex flex-col items-end leading-tight font-mono-num">
        <span className="font-semibold" style={{ color: 'var(--fg)' }}>
          {showLocal ? localFmt : headline !== '—' ? headline : usLabel}
        </span>
        {showLocal && (
          <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
            US {usLabel}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Header */}
      <div
        className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.title}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {locale === 'zh'
              ? `跨应用、国家市场、标签与${articleCount ? ` ${articleCount} 篇` : ''}深度拆解正文全文检索。`
              : `Search across apps, markets, structured tags, and the full text of${articleCount ? ` ${articleCount}` : ' all'} deep-dive teardowns.`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
            {results.totalAppsMatched} {t.appsUnit}
            {showFulltext && fulltextResult
              ? ` · ${fulltextResult.total} ${t.articlesUnit}`
              : showLegacyTeardowns
                ? ` · ${results.teardowns.length} ${t.articlesUnit}`
                : ''}
            {showCountries ? ` · ${results.countries.length} ${t.marketsUnit}` : ''}
          </span>
          <button
            type="button"
            onClick={onGoGlobe}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium cursor-pointer hover:opacity-85"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
          >
            <Globe className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            {t.goGlobe}
          </button>
        </div>
      </div>

      {/* Main Search Input */}
      <div
        className="flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-sm"
        style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)' }}
      >
        <Search className="h-5 w-5 shrink-0" style={{ color: 'var(--accent)' }} />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          placeholder={t.placeholder}
          aria-label={t.title}
          className="w-full bg-transparent text-sm sm:text-base outline-none"
          style={{ color: 'var(--fg)' }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setVisibleCount(PAGE_SIZE);
            }}
            aria-label={t.clear}
            className="rounded-lg p-1 cursor-pointer hover:opacity-80"
            style={{ color: 'var(--fg-muted)', background: 'var(--surface-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Multi-facet Selectors */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-medium pr-1" style={{ color: 'var(--fg-muted)' }}>
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </span>
        <select
          value={priceBand}
          onChange={(e) => {
            setPriceBand(e.target.value as PriceBand);
            setVisibleCount(PAGE_SIZE);
          }}
          className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
        >
          <option value="all">{t.priceAll}</option>
          <option value="free">{t.priceFree}</option>
          <option value="under3">{t.priceUnder3}</option>
          <option value="3to10">{t.price3to10}</option>
          <option value="10to25">{t.price10to25}</option>
          <option value="25plus">{t.price25plus}</option>
        </select>

        <select
          value={ratingFilter}
          onChange={(e) => {
            setRatingFilter(e.target.value as RatingFilter);
            setVisibleCount(PAGE_SIZE);
          }}
          className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
        >
          <option value="all">{t.ratingAll}</option>
          <option value="high">{t.ratingHigh}</option>
          <option value="gap">{t.ratingGap}</option>
          <option value="unrated">{t.ratingUnrated}</option>
        </select>

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SearchSort);
            setVisibleCount(PAGE_SIZE);
          }}
          className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
        >
          <option value="relevance">{t.sortRelevance}</option>
          <option value="reach">{t.sortReach}</option>
          <option value="rating">{t.sortRating}</option>
          <option value="priceDesc">{t.sortPriceDesc}</option>
          <option value="priceAsc">{t.sortPriceAsc}</option>
        </select>

        {(hasQuery || hasFilters) && (
          <button
            type="button"
            onClick={resetAll}
            className="ml-auto inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer hover:opacity-80"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)', color: 'var(--fg)' }}
          >
            <X className="h-3.5 w-3.5" />
            {t.resetFilters}
          </button>
        )}
      </div>

      {/* Filterable Tag Chip Groups */}
      {groupedTags.rows.length > 0 && (
        <div
          className="rounded-2xl border p-4 space-y-3"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
              <Tag className="h-3.5 w-3.5" />
              {t.tagsHeading}
            </span>
            {groupedTags.hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllTags((v) => !v)}
                className="text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                {showAllTags ? t.lessTags : `${t.moreTags} (+${groupedTags.hiddenCount})`}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {groupedTags.rows.map(({ group, tags }) => {
              const visibleTags = showAllTags
                ? tags
                : tags.filter((tag, idx) => idx < COLLAPSED_PER_GROUP || activeTags.includes(tag.id));
              return (
                <div key={group} className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
                  <div
                    className="w-20 shrink-0 pt-1 text-[11px] font-semibold"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    {GROUP_LABELS[group][locale]}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleTags.map((tag) => {
                      const active = activeTags.includes(tag.id);
                      const isTopic = tag.group === 'topic';
                      const chipCount = isTopic ? tag.articleCount ?? 0 : tag.count;
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => toggleTag(tag.id)}
                          aria-pressed={active}
                          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors"
                          style={{
                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                            background: active ? 'var(--accent)' : 'var(--surface-solid)',
                            color: active ? 'var(--accent-fg)' : 'var(--fg)',
                          }}
                        >
                          <span>{locale === 'zh' ? tag.labelZh : tag.labelEn}</span>
                          <span className="font-mono-num text-[10px] opacity-70">{chipCount}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Matched Teardown Articles — full-text search over article bodies */}
      {showFulltext && fulltextResult && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
            <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <span>{hasQuery || hasArticleFilter ? t.fulltextTitle : t.teardownsTitle}</span>
            <span className="font-mono-num">({fulltextResult.total})</span>
            {activeArticleTags.map((tid) => {
              const meta = tagById.get(tid);
              const label = meta ? (locale === 'zh' ? meta.labelZh : meta.labelEn) : tid;
              return (
                <button
                  key={tid}
                  type="button"
                  onClick={() => toggleTag(tid)}
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  {label} ×
                </button>
              );
            })}
          </div>
          {fulltextResult.hits.length === 0 ? (
            <div
              className="rounded-2xl border px-6 py-8 text-center text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg-muted)' }}
            >
              {t.fulltextEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {fulltextResult.hits.map((hit) => {
                const doc = hit.doc;
                const docTags = (doc.tags || [])
                  .map((tid) => tagById.get(tid))
                  .filter((meta): meta is TagMeta => Boolean(meta))
                  .sort((a, b) => (a.group === 'topic' ? -1 : 0) - (b.group === 'topic' ? -1 : 0));
                return (
                  <a
                    key={doc.slug}
                    href={doc.url || `/teardown/${doc.slug}/`}
                    onClick={(e) => {
                      trackClick('teardown', doc.slug);
                      if (doc.url) return;
                      e.preventDefault();
                      onOpenTeardown(doc.slug);
                    }}
                    className="flex flex-col gap-2 rounded-2xl border p-4 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                      <span className="font-medium" style={{ color: 'var(--accent)' }}>
                        {doc.appName}
                      </span>
                      <span className="font-mono-num">
                        {doc.date} · {doc.wordCount.toLocaleString()} {t.wordsUnit}
                      </span>
                    </div>
                    <div className="text-sm font-semibold leading-snug" style={{ color: 'var(--fg)' }}>
                      <Segments parts={hit.titleSegments} />
                    </div>
                    <p className="line-clamp-3 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                      <Segments parts={hit.snippet} />
                    </p>
                    {(hit.matchedIn.length > 0 || docTags.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {hit.matchedIn.length > 0 && (
                          <span className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                            {t.matchedPrefix}:
                          </span>
                        )}
                        {hit.matchedIn.map((field) => (
                          <span
                            key={field}
                            className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
                          >
                            {MATCHED_FIELD_LABELS[locale][field]}
                          </span>
                        ))}
                        {docTags.slice(0, 4).map((meta) => (
                          <span
                            key={meta.id}
                            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                              color: 'var(--accent)',
                            }}
                          >
                            {locale === 'zh' ? meta.labelZh : meta.labelEn}
                          </span>
                        ))}
                      </div>
                    )}
                  </a>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Lightweight teardown matches (when no text query is entered or while full-text index loads) */}
      {showLegacyTeardowns && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
            <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <span>{t.teardownsTitle}</span>
            <span className="font-mono-num">({results.totalTeardownsMatched})</span>
            {activeArticleTags.map((tid) => {
              const meta = tagById.get(tid);
              const label = meta ? (locale === 'zh' ? meta.labelZh : meta.labelEn) : tid;
              return (
                <button
                  key={tid}
                  type="button"
                  onClick={() => toggleTag(tid)}
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  {label} ×
                </button>
              );
            })}
          </div>
          {results.teardowns.length === 0 ? (
            <div
              className="rounded-2xl border px-6 py-8 text-center text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg-muted)' }}
            >
              {t.fulltextEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {results.teardowns.map(({ item }) => {
                const rawTags = item.tags ?? searchData?.tags?.teardownTags?.[item.slug] ?? [];
                const docTags = rawTags
                  .map((tid) => tagById.get(tid))
                  .filter((meta): meta is TagMeta => Boolean(meta))
                  .sort((a, b) => (a.group === 'topic' ? -1 : 0) - (b.group === 'topic' ? -1 : 0));
                return (
                  <a
                    key={item.slug}
                    href={`/teardown/${item.slug}/`}
                    onClick={(e) => {
                      e.preventDefault();
                      trackClick('teardown', item.slug);
                      onOpenTeardown(item.slug);
                    }}
                    className="flex flex-col gap-2 rounded-2xl border p-4 text-left cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                      <span className="font-medium" style={{ color: 'var(--accent)' }}>
                        {item.appName}
                      </span>
                      <span className="font-mono-num">
                        {item.date} · {item.wordCount.toLocaleString()} {t.wordsUnit}
                      </span>
                    </div>
                    <div className="text-sm font-semibold leading-snug" style={{ color: 'var(--fg)' }}>
                      {item.title}
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                      {item.summary}
                    </p>
                    {docTags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {docTags.slice(0, 4).map((meta) => (
                          <span
                            key={meta.id}
                            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                            style={{
                              background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                              color: 'var(--accent)',
                            }}
                          >
                            {locale === 'zh' ? meta.labelZh : meta.labelEn}
                          </span>
                        ))}
                      </div>
                    )}
                  </a>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Matched Countries */}
      {showCountries && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
            <Globe className="h-3.5 w-3.5" style={{ color: 'var(--cool)' }} />
            <span>{t.countriesTitle}</span>
            <span className="font-mono-num">({results.countries.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {results.countries.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  trackClick('market', m.code.toLowerCase());
                  onPickCountry(m.key);
                }}
                className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
              >
                <span className="font-mono-num font-bold" style={{ color: 'var(--accent)' }}>
                  {m.code}
                </span>
                <span>{locale === 'zh' ? m.zh : m.en}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Matched Apps */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
          <span>
            {t.appsTitle} ({results.totalAppsMatched})
          </span>
        </div>

        <div
          className="overflow-hidden rounded-2xl border"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          {visibleApps.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm space-y-4" style={{ color: 'var(--fg-muted)' }}>
              <p>{showFulltext && fulltextResult && fulltextResult.hits.length > 0 ? t.emptyAppsOnly : t.empty}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                {(hasQuery || hasFilters) && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="rounded-lg px-3 py-1.5 font-semibold cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {t.resetFilters}
                  </button>
                )}
                {[
                  { q: locale === 'zh' ? '买断' : 'buyout', label: locale === 'zh' ? '买断制' : 'Paid Upfront' },
                  { q: locale === 'zh' ? '笔记' : 'notes', label: locale === 'zh' ? '笔记手账' : 'Notes' },
                  { q: locale === 'zh' ? '离线' : 'offline', label: locale === 'zh' ? '离线隐私' : 'Offline' },
                  { q: locale === 'zh' ? '日本' : 'Japan', label: locale === 'zh' ? '日本榜' : 'Japan' },
                ].map((item) => (
                  <button
                    key={item.q}
                    type="button"
                    onClick={() => {
                      setActiveTags([]);
                      setPriceBand('all');
                      setRatingFilter('all');
                      setQuery(item.q);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className="rounded-full border px-3 py-1 font-medium cursor-pointer transition-colors hover:opacity-85"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)', color: 'var(--fg)' }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
                <span>{t.quickSuggestLabel}</span>
                <a href="/paywall/" className="underline hover:opacity-80" style={{ color: 'var(--accent)' }}>
                  {t.paywallLink}
                </a>
                <a href="/ppp/" className="underline hover:opacity-80" style={{ color: 'var(--cool)' }}>
                  {t.pppLink}
                </a>
                <a href="/rankings/" className="underline hover:opacity-80" style={{ color: 'var(--fg)' }}>
                  {t.rankingsLink}
                </a>
              </div>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                      <th className="py-3 pl-5 pr-3 font-medium">{t.colApp}</th>
                      <th className="px-3 py-3 font-medium text-right">{t.colReach}</th>
                      <th className="px-3 py-3 font-medium text-right">{t.colPrice}</th>
                      <th className="py-3 pl-3 pr-5 font-medium text-right">{t.colRating}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                    {visibleApps.map((hit) => (
                      <tr
                        key={hit.app.id}
                        className="cursor-pointer transition-colors hover:bg-[var(--surface-muted)]"
                        onClick={() => {
                          trackClick('app', hit.app.id);
                          onSelectApp(hit.app, hit.countryKey);
                        }}
                      >
                        <td className="py-3 pl-5 pr-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <AppIcon name={hit.app.name} src={hit.app.icon} size="sm" />
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold" style={{ color: 'var(--fg)' }}>
                                  {hit.app.name}
                                </span>
                                {hit.matchedTeardownSlug && (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      trackClick('teardown', hit.matchedTeardownSlug!);
                                      onOpenTeardown(hit.matchedTeardownSlug!);
                                    }}
                                    className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer"
                                    style={{
                                      background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
                                      color: 'var(--accent)',
                                    }}
                                  >
                                    {t.teardownBadge}
                                  </button>
                                )}
                              </div>
                              <div className="truncate" style={{ color: 'var(--fg-muted)' }}>
                                {hit.app.developer} · {genreLabel(hit.app.genreId, locale, hit.app.genreName)}
                              </div>
                              {hit.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {hit.tags.slice(0, 3).map((tid) => {
                                    const meta = tagById.get(tid);
                                    const label = meta ? (locale === 'zh' ? meta.labelZh : meta.labelEn) : tid;
                                    const active = activeTags.includes(tid);
                                    return (
                                      <button
                                        key={tid}
                                        type="button"
                                        onClick={(ev) => {
                                          ev.stopPropagation();
                                          toggleTag(tid);
                                        }}
                                        className="rounded-full px-2 py-0.5 text-[10px] font-medium cursor-pointer"
                                        style={{
                                          background: active ? 'var(--accent)' : 'var(--surface-muted)',
                                          color: active ? 'var(--accent-fg)' : 'var(--fg-muted)',
                                        }}
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono-num whitespace-nowrap">
                          <div className="font-semibold" style={{ color: 'var(--fg)' }}>
                            {hit.countryCount} {t.marketsUnit}
                          </div>
                          {hit.bestRank < 999 && (
                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                              {t.bestRankPrefix}{hit.bestRank}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">{renderPrice(hit)}</td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">{renderRating(hit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y" style={{ borderColor: 'var(--border)' }}>
                {visibleApps.map((hit) => (
                  <div
                    key={hit.app.id}
                    className="flex items-start gap-3 p-3.5 cursor-pointer"
                    onClick={() => {
                      trackClick('app', hit.app.id);
                      onSelectApp(hit.app, hit.countryKey);
                    }}
                  >
                    <AppIcon name={hit.app.name} src={hit.app.icon} size="md" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                          {hit.app.name}
                        </span>
                        <div className="shrink-0 text-xs">{renderPrice(hit)}</div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        <span className="truncate">
                          {hit.countryCount} {t.marketsUnit}
                          {hit.bestRank < 999 ? ` · #${hit.bestRank}` : ''}
                        </span>
                        <div>{renderRating(hit)}</div>
                      </div>
                      {hit.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {hit.tags.slice(0, 3).map((tid) => {
                            const meta = tagById.get(tid);
                            const label = meta ? (locale === 'zh' ? meta.labelZh : meta.labelEn) : tid;
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  toggleTag(tid);
                                }}
                                className="rounded-full px-2 py-0.5 text-[10px] font-medium cursor-pointer"
                                style={{ background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {remainingApps > 0 && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="rounded-xl border px-5 py-2.5 text-xs font-semibold cursor-pointer transition-colors hover:opacity-85"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)', color: 'var(--fg)' }}
            >
              {t.loadMore} ({t.remainingPrefix} {remainingApps})
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
