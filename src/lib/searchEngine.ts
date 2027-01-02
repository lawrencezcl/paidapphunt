import type { FulltextIndexPayload } from './fulltext';
import { genreLabel } from './i18n';
import type {
  AppMeta,
  GlobalSnapshot,
  Locale,
  TagMeta,
  TagsPayload,
  TeardownIndexItem,
} from '../types';

export type PriceBand = 'all' | 'free' | 'under3' | '3to10' | '10to25' | '25plus';
export type RatingFilter = 'all' | 'high' | 'gap' | 'unrated';
export type SearchSort = 'relevance' | 'reach' | 'rating' | 'priceDesc' | 'priceAsc';
export type RatingStatus = 'rated' | 'unrated' | 'pending';

export type CompactAppRow = [
  id: string,
  name: string,
  dev: string,
  genreId: string,
  usPrice: number,
  rating: number | null,
  ratingCount: number,
  hasLookupNum: number,
  countryCount: number,
  bestRank: number,
  tagIds: string[],
];

export interface SearchIndexPayload {
  generatedAt: string;
  apps: CompactAppRow[];
  markets: Array<{ key: string; code: string; zh: string; en: string; region: string }>;
  teardowns: Array<{
    slug: string;
    title: string;
    appId: string;
    appName: string;
    dev: string;
    genreId: string;
    date: string;
    summary: string;
    wordCount: number;
  }>;
}

export interface SearchData {
  tags: TagsPayload | null;
  teardowns: TeardownIndexItem[];
  searchIndex: SearchIndexPayload | null;
}

export interface SearchOptions {
  query: string;
  locale: Locale;
  activeTags?: string[];
  priceBand?: PriceBand;
  ratingFilter?: RatingFilter;
  sort?: SearchSort;
  appLimit?: number;
  countryLimit?: number;
  tagLimit?: number;
  teardownLimit?: number;
}

export interface CountryHit {
  key: string;
  code: string;
  zh: string;
  en: string;
  region: string;
  score: number;
}

export interface TagHit {
  tag: TagMeta;
  score: number;
}

export interface TeardownHit {
  item: TeardownIndexItem;
  score: number;
}

export interface AppHit {
  app: AppMeta;
  countryKey: string | null;
  countryCount: number;
  bestRank: number;
  usPrice: number;
  localPriceLabel: string;
  ratingStatus: RatingStatus;
  tags: string[];
  score: number;
  matchedTeardownSlug: string | null;
}

export interface SearchResults {
  countries: CountryHit[];
  tags: TagHit[];
  teardowns: TeardownHit[];
  apps: AppHit[];
  totalAppsMatched: number;
  totalTeardownsMatched: number;
}

const CJK_RUN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const LATIN_TOKEN_RE = /[a-z0-9]+(?:[-_.][a-z0-9]+)*/g;

let cachedPromise: Promise<SearchData> | null = null;
let cachedFulltextPromise: Promise<FulltextIndexPayload | null> | null = null;

async function fetchJsonOrNull<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function loadSearchData(): Promise<SearchData> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      fetchJsonOrNull<TagsPayload>('/data/tags.json'),
      fetchJsonOrNull<TeardownIndexItem[]>('/data/teardowns-index.json'),
      fetchJsonOrNull<SearchIndexPayload>('/data/search-index.json'),
    ]).then(([tags, teardowns, searchIndex]) => {
      const validTags =
        tags && Array.isArray(tags.tags) && tags.appTags && typeof tags.appTags === 'object'
          ? tags
          : null;
      const validTeardowns: TeardownIndexItem[] =
        Array.isArray(teardowns) && teardowns.length > 0
          ? teardowns.map((t) => ({
              ...t,
              tags: t.tags ?? validTags?.teardownTags?.[t.slug],
            }))
          : Array.isArray(searchIndex?.teardowns)
          ? searchIndex.teardowns.map((t) => ({
              slug: t.slug,
              title: t.title,
              appId: t.appId,
              appName: t.appName,
              developer: t.dev,
              genreId: t.genreId,
              genreLabel: genreLabel(t.genreId, 'en'),
              date: t.date,
              summary: t.summary,
              wordCount: t.wordCount,
              tags: validTags?.teardownTags?.[t.slug],
            }))
          : [];
      const validIndex =
        searchIndex && Array.isArray(searchIndex.apps) ? searchIndex : null;
      return { tags: validTags, teardowns: validTeardowns, searchIndex: validIndex };
    });
  }
  return cachedPromise;
}

export function resetSearchCache(): void {
  cachedPromise = null;
  cachedFulltextPromise = null;
}

/**
 * Lazy-load the teardown full-text index (~500 KB gzip) only when the search
 * view needs article-body search. Not part of loadSearchData() so the ⌘K
 * command palette stays lightweight.
 */
export function loadFulltextIndex(): Promise<FulltextIndexPayload | null> {
  if (!cachedFulltextPromise) {
    cachedFulltextPromise = fetchJsonOrNull<FulltextIndexPayload>('/data/fulltext-index.json')
      .then((raw) => (raw && Array.isArray(raw.docs) ? raw : null))
      .catch(() => null);
  }
  return cachedFulltextPromise;
}

export function classifyAppRating(app: {
  hasLookup: boolean;
  rating: number | null;
  ratingCount: number;
}): RatingStatus {
  if (!app.hasLookup) return 'pending';
  if (app.rating === null || app.rating <= 0 || app.ratingCount <= 0) return 'unrated';
  return 'rated';
}

export interface TokenBag {
  primary: string[];
  bigrams: string[];
}

export function tokenizeQuery(raw: string): TokenBag {
  const q = raw.toLowerCase().trim();
  const primarySet = new Set<string>();
  const bigramSet = new Set<string>();
  if (!q) return { primary: [], bigrams: [] };

  for (const m of q.matchAll(LATIN_TOKEN_RE)) {
    const tok = m[0];
    primarySet.add(tok);
    if (/[-_.]/.test(tok)) {
      for (const part of tok.split(/[-_.]+/)) {
        if (part) primarySet.add(part);
      }
    }
  }
  for (const m of q.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    primarySet.add(run);
    if (run.length >= 3) {
      for (let i = 0; i < run.length - 1; i++) {
        bigramSet.add(run.slice(i, i + 2));
      }
    }
  }
  return { primary: [...primarySet], bigrams: [...bigramSet] };
}

export function subsequenceScore(needle: string, haystack: string): number {
  const n = needle.replace(/\s+/g, '');
  if (n.length < 3 || !/^[a-z0-9]+$/.test(n)) return 0;
  let ni = 0;
  let first = -1;
  let last = -1;
  for (let hi = 0; hi < haystack.length && ni < n.length; hi++) {
    if (haystack[hi] === n[ni]) {
      if (first === -1) first = hi;
      last = hi;
      ni++;
    }
  }
  if (ni !== n.length) return 0;
  const span = Math.max(n.length, last - first + 1);
  return 30 + Math.round((n.length / span) * 15);
}

function hasWordBoundaryMatch(text: string, q: string): boolean {
  const idx = text.indexOf(q);
  if (idx === -1) return false;
  if (idx === 0) return true;
  const prev = text[idx - 1];
  return /[\s\-_:/·.,(]/.test(prev);
}

function matchPriceBand(price: number, band: PriceBand): boolean {
  if (band === 'all') return true;
  if (band === 'free') return price === 0;
  if (band === 'under3') return price > 0 && price < 3;
  if (band === '3to10') return price >= 3 && price < 10;
  if (band === '10to25') return price >= 10 && price < 25;
  return price >= 25;
}

function matchRatingFilter(app: AppMeta, status: RatingStatus, filter: RatingFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'unrated') return status === 'unrated';
  if (status !== 'rated' || app.rating === null) return false;
  return filter === 'high' ? app.rating >= 4.5 : app.rating <= 3.8;
}

interface SnapshotAppStats {
  countryCount: number;
  bestRank: number;
  countryKey: string | null;
  localPriceLabel: string;
}

const statsCache = new WeakMap<GlobalSnapshot, Map<string, SnapshotAppStats>>();
const indexRowCache = new WeakMap<SearchIndexPayload, Map<string, CompactAppRow>>();

function getSnapshotStats(snapshot: GlobalSnapshot): Map<string, SnapshotAppStats> {
  const hit = statsCache.get(snapshot);
  if (hit) return hit;
  const sets = new Map<string, { countries: Set<string>; bestRank: number; countryKey: string; price: string }>();
  for (const [cc, market] of Object.entries(snapshot.markets)) {
    for (const rows of Object.values(market.charts)) {
      for (const row of rows) {
        const cur = sets.get(row.id);
        if (!cur) {
          sets.set(row.id, { countries: new Set([cc]), bestRank: row.r, countryKey: cc, price: row.p });
        } else {
          cur.countries.add(cc);
          if (row.r < cur.bestRank) {
            cur.bestRank = row.r;
            cur.countryKey = cc;
            cur.price = row.p;
          }
        }
      }
    }
  }
  const out = new Map<string, SnapshotAppStats>();
  for (const [id, v] of sets.entries()) {
    out.set(id, {
      countryCount: v.countries.size,
      bestRank: v.bestRank,
      countryKey: v.countryKey,
      localPriceLabel: v.price,
    });
  }
  statsCache.set(snapshot, out);
  return out;
}

function getIndexRowMap(index: SearchIndexPayload): Map<string, CompactAppRow> {
  const hit = indexRowCache.get(index);
  if (hit) return hit;
  const map = new Map<string, CompactAppRow>();
  for (const row of index.apps) map.set(row[0], row);
  indexRowCache.set(index, map);
  return map;
}

function scoreField(value: string, q: string, exact: number, prefix: number, sub: number): number {
  if (!value) return 0;
  if (value === q) return exact;
  if (value.startsWith(q)) return prefix;
  if (value.includes(q)) return hasWordBoundaryMatch(value, q) ? sub + 30 : sub;
  return 0;
}

function tokenMatchesHaystack(hay: string, tok: string): boolean {
  if (!tok) return false;
  if (/^[a-z0-9]+$/.test(tok)) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return re.test(hay);
  }
  return hay.includes(tok);
}

function allTokensMatch(hay: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  return tokens.every((tok) => tokenMatchesHaystack(hay, tok));
}

export function tagDisplayCount(tag: TagMeta): number {
  return tag.group === 'topic' ? (tag.articleCount ?? tag.count) : tag.count;
}

export function searchCatalog(
  snapshot: GlobalSnapshot,
  data: Partial<SearchData> | null | undefined,
  opts: SearchOptions,
): SearchResults {
  const q = opts.query.trim().toLowerCase();
  const bag = tokenizeQuery(q);
  const activeTags = opts.activeTags ?? [];
  const priceBand = opts.priceBand ?? 'all';
  const ratingFilter = opts.ratingFilter ?? 'all';
  const sort = opts.sort ?? 'relevance';
  const tagsList = data?.tags?.tags ?? [];
  const appTagsMap = data?.tags?.appTags ?? {};
  const teardownsList = data?.teardowns ?? [];
  const indexMap = data?.searchIndex ? getIndexRowMap(data.searchIndex) : null;
  const snapStats = getSnapshotStats(snapshot);

  const tagById = new Map<string, TagMeta>();
  const matchedTagIds = new Map<string, number>();
  const tagHits: TagHit[] = [];

  for (const tag of tagsList) {
    tagById.set(tag.id, tag);
    if (!q) {
      if (tag.indexable) tagHits.push({ tag, score: tagDisplayCount(tag) });
      continue;
    }
    const idL = tag.id.toLowerCase();
    const zhL = tag.labelZh.toLowerCase();
    const enL = tag.labelEn.toLowerCase();
    let score = Math.max(
      scoreField(idL, q, 900, 620, 420),
      scoreField(zhL, q, 900, 620, 420),
      scoreField(enL, q, 900, 620, 420),
    );
    if (score === 0) {
      const hay = `${idL} ${zhL} ${enL}`;
      if (bag.primary.length > 0 && allTokensMatch(hay, bag.primary)) {
        score = 140 * bag.primary.length;
      } else if (bag.primary.length === 1 && bag.bigrams.length > 0) {
        for (const bg of bag.bigrams) {
          if (hay.includes(bg)) score += 80;
        }
      }
    }
    if (score > 0) {
      tagHits.push({ tag, score });
      matchedTagIds.set(tag.id, score);
    }
  }
  tagHits.sort((a, b) => b.score - a.score || tagDisplayCount(b.tag) - tagDisplayCount(a.tag));

  const countries: CountryHit[] = [];
  const marketEntries = Object.entries(snapshot.markets);
  const marketSource =
    marketEntries.length > 0
      ? marketEntries.map(([key, m]) => ({ key, code: m.code, zh: m.zh, en: m.en, region: m.region }))
      : (data?.searchIndex?.markets ?? []);
  for (const m of marketSource) {
    if (!q) {
      countries.push({ ...m, score: 1 });
      continue;
    }
    const codeL = m.code.toLowerCase();
    const zhL = m.zh.toLowerCase();
    const enL = m.en.toLowerCase();
    let score = Math.max(
      scoreField(codeL, q, 900, 600, 380),
      scoreField(zhL, q, 850, 600, 400),
      scoreField(enL, q, 850, 600, 400),
    );
    if (score === 0) {
      const hay = `${codeL} ${zhL} ${enL} ${m.region.toLowerCase()}`;
      if (bag.primary.length > 0 && allTokensMatch(hay, bag.primary)) {
        score = 150 * bag.primary.length;
      } else if (bag.primary.length === 1 && bag.bigrams.length > 0) {
        for (const bg of bag.bigrams) if (hay.includes(bg)) score += 70;
      }
    }
    if (score > 0) countries.push({ ...m, score });
  }
  countries.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));

  const teardownHits: TeardownHit[] = [];
  const teardownByAppId = new Map<string, TeardownIndexItem>();
  const matchedTeardownByAppId = new Map<string, TeardownHit>();
  const teardownTagsMap = data?.tags?.teardownTags ?? {};
  const articleTagUniverse = new Set<string>();
  if (data?.tags?.teardownInverted) {
    for (const tid of Object.keys(data.tags.teardownInverted)) articleTagUniverse.add(tid);
  }
  for (const ids of Object.values(teardownTagsMap)) {
    for (const tid of ids) articleTagUniverse.add(tid);
  }
  for (const item of teardownsList) {
    for (const tid of item.tags ?? []) articleTagUniverse.add(tid);
  }
  const activeArticleTags = activeTags.filter((tid) => articleTagUniverse.has(tid));

  for (const item of teardownsList) {
    if (item.appId && !teardownByAppId.has(item.appId)) teardownByAppId.set(item.appId, item);
    if (activeArticleTags.length > 0) {
      const itemTags = item.tags ?? teardownTagsMap[item.slug] ?? [];
      if (!activeArticleTags.every((tid) => itemTags.includes(tid))) continue;
    }
    if (!q) {
      teardownHits.push({ item, score: 1 });
      continue;
    }
    const titleL = item.title.toLowerCase();
    const appL = item.appName.toLowerCase();
    const devL = item.developer.toLowerCase();
    const sumL = item.summary.toLowerCase();
    const genreL = `${item.genreLabel} ${genreLabel(item.genreId, 'zh')}`.toLowerCase();
    let score = 0;
    if (item.appId === q) score = 1000;
    else {
      score = Math.max(
        scoreField(titleL, q, 900, 650, 450),
        scoreField(appL, q, 880, 620, 410),
        scoreField(devL, q, 300, 260, 220),
        sumL.includes(q) ? 160 : 0,
        genreL.includes(q) ? 150 : 0,
      );
    }
    if (score === 0) {
      const hay = `${titleL} ${appL} ${devL} ${sumL} ${genreL}`;
      if (bag.primary.length > 0 && allTokensMatch(hay, bag.primary)) {
        score = Math.min(50 * bag.primary.length, 150);
      } else if (bag.primary.length === 1 && bag.bigrams.length > 0) {
        for (const bg of bag.bigrams) if (hay.includes(bg)) score += 25;
        score = Math.min(score, 150);
      }
    }
    if (score === 0) {
      score = Math.max(subsequenceScore(q, titleL), subsequenceScore(q, appL));
    }
    if (score > 0) {
      const hit = { item, score };
      teardownHits.push(hit);
      if (item.appId && (!matchedTeardownByAppId.has(item.appId) || score > matchedTeardownByAppId.get(item.appId)!.score)) {
        matchedTeardownByAppId.set(item.appId, hit);
      }
    }
  }
  teardownHits.sort((a, b) => b.score - a.score || b.item.date.localeCompare(a.item.date));

  const matchedApps: AppHit[] = [];
  for (const app of Object.values(snapshot.apps)) {
    const idxRow = indexMap?.get(app.id);
    const st = snapStats.get(app.id);
    const countryCount = st?.countryCount ?? idxRow?.[8] ?? 0;
    const bestRank = st?.bestRank ?? idxRow?.[9] ?? 999;
    const countryKey = st?.countryKey ?? null;
    const usPrice = app.usPrice > 0 ? app.usPrice : (idxRow?.[4] ?? 0);
    const localPriceLabel = st?.localPriceLabel || app.usFormattedPrice || (usPrice > 0 ? `$${usPrice.toFixed(2)}` : '');
    const ratingStatus = classifyAppRating(app);
    const appTags = appTagsMap[app.id] ?? idxRow?.[10] ?? [];

    if (activeTags.length > 0 && !activeTags.every((tid) => appTags.includes(tid))) continue;
    if (!matchPriceBand(usPrice, priceBand)) continue;
    if (!matchRatingFilter(app, ratingStatus, ratingFilter)) continue;

    let score = 0;
    if (!q) {
      score = 1;
    } else {
      const titleL = app.name.toLowerCase();
      const devL = app.developer.toLowerCase();
      const genreZh = genreLabel(app.genreId, 'zh', app.genreName).toLowerCase();
      const genreEn = genreLabel(app.genreId, 'en', app.genreName).toLowerCase();

      if (app.id === q) score = 1000;
      else if (titleL === q) score = 900;
      else if (titleL.startsWith(q)) score = 650;
      else if (titleL.includes(q)) score = hasWordBoundaryMatch(titleL, q) ? 490 : 450;
      else if (devL === q) score = 340;
      else if (devL.startsWith(q)) score = 280;
      else if (devL.includes(q)) score = 220;

      if (score === 0 && appTags.length > 0) {
        let bestTag = 0;
        for (const tid of appTags) {
          const hitScore = matchedTagIds.get(tid);
          if (hitScore) {
            bestTag = Math.max(bestTag, hitScore >= 900 ? 210 : 180);
          } else if (tid.toLowerCase().includes(q)) {
            bestTag = Math.max(bestTag, tid.toLowerCase() === q ? 210 : 180);
          }
        }
        score = bestTag;
      }

      if (score === 0 && (genreZh.includes(q) || genreEn.includes(q))) {
        score = genreZh === q || genreEn === q ? 175 : 150;
      }

      const tdMatch = matchedTeardownByAppId.get(app.id);
      if (score === 0 && tdMatch) {
        score = 120;
      }

      if (score === 0 && (bag.primary.length > 0 || bag.bigrams.length > 0)) {
        const tagText = appTags
          .map((tid) => {
            const tm = tagById.get(tid);
            return tm ? `${tid} ${tm.labelZh} ${tm.labelEn}` : tid;
          })
          .join(' ')
          .toLowerCase();
        const hay = `${titleL} ${devL} ${genreZh} ${genreEn} ${tagText}`;
        let tokScore = 0;
        if (bag.primary.length > 0 && allTokensMatch(hay, bag.primary)) {
          tokScore = 45 * bag.primary.length;
        } else if (bag.primary.length === 1 && bag.bigrams.length > 0) {
          for (const bg of bag.bigrams) if (hay.includes(bg)) tokScore += 22;
        }
        score = Math.min(tokScore, 115);
      }

      if (score === 0) {
        score = subsequenceScore(q, titleL);
      }
      if (score <= 0) continue;
    }

    matchedApps.push({
      app,
      countryKey,
      countryCount,
      bestRank,
      usPrice,
      localPriceLabel,
      ratingStatus,
      tags: appTags,
      score,
      matchedTeardownSlug: matchedTeardownByAppId.get(app.id)?.item.slug ?? teardownByAppId.get(app.id)?.slug ?? null,
    });
  }

  matchedApps.sort((a, b) => {
    if (sort === 'reach' || (sort === 'relevance' && !q)) {
      return b.countryCount - a.countryCount || a.bestRank - b.bestRank || b.app.ratingCount - a.app.ratingCount;
    }
    if (sort === 'rating') {
      const ra = a.ratingStatus === 'rated' && a.app.rating !== null ? a.app.rating : -1;
      const rb = b.ratingStatus === 'rated' && b.app.rating !== null ? b.app.rating : -1;
      return rb - ra || b.app.ratingCount - a.app.ratingCount;
    }
    if (sort === 'priceDesc') return b.usPrice - a.usPrice || b.countryCount - a.countryCount;
    if (sort === 'priceAsc') return a.usPrice - b.usPrice || b.countryCount - a.countryCount;
    return (
      b.score - a.score ||
      b.countryCount - a.countryCount ||
      b.app.ratingCount - a.app.ratingCount ||
      a.bestRank - b.bestRank
    );
  });

  const totalAppsMatched = matchedApps.length;
  const totalTeardownsMatched = teardownHits.length;
  return {
    countries: countries.slice(0, opts.countryLimit ?? (q ? 8 : 6)),
    tags: tagHits.slice(0, opts.tagLimit ?? (q ? 10 : 12)),
    teardowns: teardownHits.slice(0, opts.teardownLimit ?? (q ? 6 : 4)),
    apps: opts.appLimit !== undefined ? matchedApps.slice(0, opts.appLimit) : matchedApps,
    totalAppsMatched,
    totalTeardownsMatched,
  };
}
