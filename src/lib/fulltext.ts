/**
 * PaidAppHunt — client-side full-text search over teardown articles.
 *
 * Pure, dependency-free module (unit tested in fulltext.test.ts).
 * The index payload (/data/fulltext-index.json) contains plain-text bodies
 * produced at build time by scripts/build-tags.mjs; no markdown or HTML is
 * executed here and highlights are emitted as plain segments for React to
 * render safely (never via innerHTML).
 */

export interface FulltextDoc {
  slug: string;
  /** Optional canonical URL when the document is not a /teardown/<slug>/ article (e.g. daily ranking reports). */
  url?: string;
  title: string;
  appId: string;
  appName: string;
  developer: string;
  genreId: string;
  date: string;
  summary: string;
  wordCount: number;
  tags: string[];
  headings: string[];
  body: string;
}

export interface FulltextIndexPayload {
  generatedAt: string;
  totalDocs: number;
  docs: FulltextDoc[];
}

export type FulltextMatchedField = 'title' | 'app' | 'developer' | 'tag' | 'summary' | 'heading' | 'body';

export interface TextSegment {
  t: string;
  m: boolean;
}

export interface FulltextHit {
  doc: FulltextDoc;
  score: number;
  matchedIn: FulltextMatchedField[];
  titleSegments: TextSegment[];
  snippet: TextSegment[];
}

export type FulltextSort = 'relevance' | 'date' | 'wordCount';

export interface FulltextOptions {
  /** Article must include ALL of these tag ids (AND semantics) */
  tags?: string[];
  /** Tag ids that matched the textual query elsewhere (boost + match) */
  queryMatchedTagIds?: Set<string>;
  sort?: FulltextSort;
  limit?: number;
}

export interface FulltextResult {
  hits: FulltextHit[];
  total: number;
  query: string;
}

interface ParsedQuery {
  phrase: string;
  terms: string[]; // whitespace-separated terms (lowercased)
  latinTokens: string[];
  cjkRuns: string[];
  bigrams: string[];
}

const CJK_RUN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const LATIN_TOKEN_RE = /[a-z0-9]+/g;
const SNIPPET_BEFORE = 64;
const SNIPPET_AFTER = 118;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseFulltextQuery(raw: string): ParsedQuery {
  const phrase = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!phrase) return { phrase: '', terms: [], latinTokens: [], cjkRuns: [], bigrams: [] };
  const terms = phrase.split(' ').filter(Boolean);
  const latin = new Set<string>();
  const cjk = new Set<string>();
  const bigrams = new Set<string>();
  for (const m of phrase.matchAll(LATIN_TOKEN_RE)) {
    if (m[0].length >= 2) latin.add(m[0]);
  }
  for (const m of phrase.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    if (run.length >= 2) cjk.add(run);
    if (run.length >= 3) {
      for (let i = 0; i < run.length - 1; i++) bigrams.add(run.slice(i, i + 2));
    } else if (run.length === 2) {
      bigrams.add(run);
    }
  }
  return {
    phrase,
    terms,
    latinTokens: [...latin],
    cjkRuns: [...cjk],
    bigrams: [...bigrams],
  };
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while (count < 500) {
    const at = haystack.indexOf(needle, idx);
    if (at === -1) break;
    count += 1;
    idx = at + needle.length;
  }
  return count;
}

function cjkBigramCoverage(haystack: string, run: string): number {
  if (run.length < 2) return haystack.includes(run) ? 1 : 0;
  const total = Math.max(1, run.length - 1);
  let hit = 0;
  for (let i = 0; i < run.length - 1; i++) {
    if (haystack.includes(run.slice(i, i + 2))) hit += 1;
  }
  return hit / total;
}

const COVERAGE_THRESHOLD = 0.6;

/** Score one term against a combined haystack using phrase + bigram coverage. */
function matchTerm(haystack: string, term: string, bigrams: string[]): { hit: boolean; coverage: number } {
  if (!term) return { hit: false, coverage: 0 };
  if (/^[a-z0-9]+$/.test(term)) {
    const hit = haystack.includes(term);
    return { hit, coverage: hit ? 1 : 0 };
  }
  if (haystack.includes(term)) return { hit: true, coverage: 1 };
  // CJK (or mixed) term: require bigram coverage threshold
  const hasCjk = /[\u3400-\u4dbf\u4e00-\u9fff]/.test(term);
  if (!hasCjk) return { hit: false, coverage: 0 };
  // collect bigrams for this term only
  const termBigrams: string[] = [];
  for (const m of term.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    if (run.length < 2) continue;
    for (let i = 0; i < run.length - 1; i++) termBigrams.push(run.slice(i, i + 2));
  }
  const list = termBigrams.length > 0 ? termBigrams : bigrams;
  if (list.length === 0) return { hit: false, coverage: 0 };
  let hits = 0;
  for (const bg of list) if (haystack.includes(bg)) hits += 1;
  const coverage = hits / list.length;
  return { hit: coverage >= COVERAGE_THRESHOLD, coverage };
}

interface DocScore {
  score: number;
  matchedIn: FulltextMatchedField[];
  needles: string[];
}

export function scoreFulltextDoc(
  doc: FulltextDoc,
  parsed: ParsedQuery,
  queryMatchedTagIds?: Set<string>,
): DocScore | null {
  if (!parsed.phrase) return null;
  const titleL = doc.title.toLowerCase();
  const appIdL = String(doc.appId || '').toLowerCase();
  const appL = doc.appName.toLowerCase();
  const devL = doc.developer.toLowerCase();
  const summaryL = doc.summary.toLowerCase();
  const headingsL = doc.headings.join('\n').toLowerCase();
  const bodyL = doc.body.toLowerCase();
  const tagsL = doc.tags.join(' ').toLowerCase();
  const hay = `${titleL}\n${appIdL}\n${appL}\n${devL}\n${tagsL}\n${summaryL}\n${headingsL}\n${bodyL}`;

  const matchedIn = new Set<FulltextMatchedField>();
  const needles = new Set<string>();
  let score = 0;

  // --- 1) Every whitespace-separated term must match somewhere (AND) --------
  let termScore = 0;
  let matchedTerms = 0;
  for (const term of parsed.terms) {
    const { hit, coverage } = matchTerm(hay, term, parsed.bigrams);
    if (!hit) return null;
    matchedTerms += 1;
    termScore += 40 * coverage;
    if (coverage >= 1) needles.add(term);
  }
  if (matchedTerms === 0) return null;

  // --- 2) Phrase-level bonuses ---------------------------------------------
  const q = parsed.phrase;
  if (titleL === q) {
    score += 1200;
    matchedIn.add('title');
  } else if (titleL.startsWith(q)) {
    score += 820;
    matchedIn.add('title');
  } else if (titleL.includes(q)) {
    score += 520;
    matchedIn.add('title');
  } else {
    // all terms present in title (non-contiguous)
    if (parsed.terms.every((t) => titleL.includes(t))) {
      score += 360;
      matchedIn.add('title');
    }
  }
  if (titleL.includes(q) || parsed.terms.some((t) => titleL.includes(t))) needles.add(q);

  if (q === appL) score += 420;
  else if (appL.includes(q)) score += 300;
  else if (parsed.terms.some((t) => appL.includes(t))) score += 200;
  if (score >= 200 && (appL.includes(q) || parsed.terms.some((t) => appL.includes(t)))) matchedIn.add('app');

  if (q === doc.appId) score += 900;
  if (devL.includes(q)) {
    score += 140;
    matchedIn.add('developer');
  }

  if (tagsL.includes(q)) {
    score += 110;
    matchedIn.add('tag');
  } else if (queryMatchedTagIds && doc.tags.some((t) => queryMatchedTagIds.has(t))) {
    score += 90;
    matchedIn.add('tag');
  }

  if (summaryL.includes(q)) {
    score += 190;
    matchedIn.add('summary');
  } else if (parsed.terms.every((t) => summaryL.includes(t))) {
    score += 130;
    matchedIn.add('summary');
  }

  if (headingsL.includes(q)) {
    score += 240;
    matchedIn.add('heading');
  } else if (parsed.terms.every((t) => headingsL.includes(t))) {
    score += 90;
    matchedIn.add('heading');
  }

  // --- 3) Body frequency (phrase count + bigram counts) ---------------------
  const phraseCount = countOccurrences(bodyL, q);
  let bodyScore = 0;
  if (phraseCount > 0) {
    bodyScore += Math.min(460, 60 + phraseCount * 26);
    matchedIn.add('body');
    needles.add(q);
  } else {
    let bgHits = 0;
    for (const bg of parsed.bigrams) {
      const c = countOccurrences(bodyL, bg);
      if (c > 0) {
        bgHits += 1;
        needles.add(bg);
      }
    }
    for (const tok of parsed.latinTokens) {
      if (bodyL.includes(tok)) bgHits += 1;
    }
    if (bgHits > 0) {
      bodyScore += Math.min(320, 30 + bgHits * 24);
      matchedIn.add('body');
    }
  }
  // Latin token hits in body when phrase (with spaces) is not contiguous
  if (parsed.latinTokens.length > 0 && phraseCount === 0) {
    let tokHits = 0;
    for (const tok of parsed.latinTokens) {
      if (bodyL.includes(tok)) tokHits += 1;
    }
    if (tokHits > 0) {
      bodyScore += Math.min(180, tokHits * 30);
      matchedIn.add('body');
    }
  }

  // Mild length normalization so long docs don't dominate purely by size
  const lengthFactor = 1 + Math.log10(Math.max(1, doc.body.length / 6000));
  score += Math.round((termScore + bodyScore) / lengthFactor);

  if (score <= 0) return null;
  if (matchedIn.size === 0) matchedIn.add('body');

  // Build highlight needles: prefer phrase, then terms, then bigrams
  const needleList = new Set<string>();
  if (q) needleList.add(q);
  for (const t of parsed.terms) if (t.length >= 2) needleList.add(t);
  for (const n of needles) if (n.length >= 2) needleList.add(n);
  return {
    score,
    matchedIn: [...matchedIn],
    needles: [...needleList].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length),
  };
}

/** Split `text` into highlighted / plain segments using case-insensitive needles. */
export function highlightSegments(text: string, needles: string[]): TextSegment[] {
  const cleanNeedles = [...new Set(needles.map((n) => n.toLowerCase()).filter((n) => n.length >= 2))];
  if (!text) return [];
  if (cleanNeedles.length === 0) return [{ t: text, m: false }];
  const pattern = new RegExp(cleanNeedles.map(escapeRegExp).join('|'), 'gi');
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > last) segments.push({ t: text.slice(last, idx), m: false });
    segments.push({ t: match[0], m: true });
    last = idx + match[0].length;
  }
  if (last < text.length) segments.push({ t: text.slice(last), m: false });
  return segments.length > 0 ? segments : [{ t: text, m: false }];
}

/** Build a highlighted snippet around the first/best match in the body. */
export function buildSnippet(doc: FulltextDoc, needles: string[], fallbackText?: string): TextSegment[] {
  const body = doc.body || '';
  const lower = body.toLowerCase();
  const candidates = needles.filter((n) => n.length >= 2).map((n) => n.toLowerCase());
  let pos = -1;
  // Prefer the full phrase, then longer needles, then bigrams
  for (const cand of [...candidates].sort((a, b) => b.length - a.length)) {
    const at = lower.indexOf(cand);
    if (at !== -1) {
      pos = at;
      break;
    }
  }
  if (pos === -1) {
    const src = (fallbackText ?? doc.summary ?? body).trim();
    return highlightSegments(src.slice(0, 200), needles);
  }
  let start = Math.max(0, pos - SNIPPET_BEFORE);
  let end = Math.min(body.length, pos + SNIPPET_AFTER);
  // Snap to nearby whitespace/newline without wandering too far
  if (start > 0) {
    const nl = body.lastIndexOf('\n', start);
    const sp = body.lastIndexOf(' ', start);
    const snap = Math.max(nl, sp);
    if (snap !== -1 && start - snap <= 16) start = snap + 1;
  }
  if (end < body.length) {
    const nl = body.indexOf('\n', end);
    const sp = body.indexOf(' ', end);
    const opts = [nl, sp].filter((v) => v !== -1);
    if (opts.length > 0) {
      const snap = Math.min(...opts);
      if (snap - end <= 16) end = snap;
    }
  }
  const prefix = start > 0 ? '…' : '';
  const suffix = end < body.length ? '…' : '';
  const raw = `${prefix}${body.slice(start, end).trim()}${suffix}`;
  return highlightSegments(raw.replace(/\s+/g, ' '), needles);
}

/** Search teardown full-text docs. Empty query + tags → tag-filtered listing. */
export function searchFulltext(
  index: FulltextIndexPayload | null | undefined,
  rawQuery: string,
  opts: FulltextOptions = {},
): FulltextResult {
  const docs = index?.docs ?? [];
  const tags = opts.tags ?? [];
  const sort = opts.sort ?? 'relevance';
  const limit = opts.limit ?? 20;
  const parsed = parseFulltextQuery(rawQuery);

  const tagFiltered = tags.length > 0 ? docs.filter((d) => tags.every((t) => d.tags.includes(t))) : docs;

  if (!parsed.phrase) {
    const base = [...tagFiltered].sort(
      sort === 'wordCount'
        ? (a, b) => b.wordCount - a.wordCount || a.slug.localeCompare(b.slug)
        : (a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
    );
    return {
      hits: base.slice(0, limit).map((doc) => ({
        doc,
        score: 0,
        matchedIn: [],
        titleSegments: [{ t: doc.title, m: false }],
        snippet: highlightSegments(String(doc.summary || '').slice(0, 200), []),
      })),
      total: base.length,
      query: '',
    };
  }

  const scored: FulltextHit[] = [];
  for (const doc of tagFiltered) {
    const res = scoreFulltextDoc(doc, parsed, opts.queryMatchedTagIds);
    if (!res) continue;
    scored.push({
      doc,
      score: res.score,
      matchedIn: res.matchedIn,
      titleSegments: highlightSegments(doc.title, res.needles),
      snippet: buildSnippet(doc, res.needles),
    });
  }

  scored.sort((a, b) => {
    if (sort === 'date') return b.doc.date.localeCompare(a.doc.date) || b.score - a.score || a.doc.slug.localeCompare(b.doc.slug);
    if (sort === 'wordCount') return b.doc.wordCount - a.doc.wordCount || b.score - a.score;
    return b.score - a.score || b.doc.date.localeCompare(a.doc.date) || a.doc.slug.localeCompare(b.doc.slug);
  });

  return { hits: scored.slice(0, limit), total: scored.length, query: parsed.phrase };
}
