import { estimateReadMinutes, isSafeHttpUrl } from './radar';
import type {
  CaseStudyMonetization,
  CaseStudyOrigin,
  CaseStudyPlatform,
  GroundingSource,
  IndieCaseStudy,
} from '../types/radar';

export const CASE_BATCH_SIZE = 10;

export const CASE_CATEGORIES = [
  'Productivity',
  'Utilities',
  'Developer Tools',
  'Photo & Video',
  'Health & Fitness',
  'AI Tools',
  'Finance',
  'Education',
] as const;

export interface CaseStudyFilterOptions {
  category?: string;
  platform?: CaseStudyPlatform | 'all';
  monetization?: CaseStudyMonetization | 'all';
  q?: string;
  sortBy?: 'newest' | 'revenue' | 'views';
}

export function slugifyCaseStudy(productName: string, founderName: string): string {
  const base = `${productName}-${founderName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return base || `indie-case-${Date.now().toString(36)}`;
}

export function parseRevenueUsd(revenueLabel: string, fallbackUsd = 5000): number {
  const raw = (revenueLabel || '').toLowerCase().replace(/,/g, '').trim();
  const match = raw.match(/\$?\s*(\d+(?:\.\d+)?)\s*([km](?![a-z]))?/);
  if (!match) return Math.max(0, Math.round(fallbackUsd));
  let val = Number(match[1]);
  if (!Number.isFinite(val)) return Math.max(0, Math.round(fallbackUsd));
  const unit = match[2];
  if (unit === 'm') val *= 1_000_000;
  else if (unit === 'k') val *= 1_000;
  if (raw.includes('arr') || raw.includes('/yr') || raw.includes('year')) {
    val = val / 12;
  }
  return Math.max(0, Math.round(val));
}

export interface RawCaseStudyInput {
  title?: unknown;
  subtitle?: unknown;
  founderName?: unknown;
  founderHandle?: unknown;
  founderLocation?: unknown;
  productName?: unknown;
  productUrl?: unknown;
  platform?: unknown;
  category?: unknown;
  revenueLabel?: unknown;
  monthlyRevenueUsd?: unknown;
  monetizationModel?: unknown;
  buildTimeLabel?: unknown;
  teamSize?: unknown;
  techStack?: unknown;
  summary?: unknown;
  keyTakeaways?: unknown;
  growthChannels?: unknown;
  markdownContent?: unknown;
  thinkingSummary?: unknown;
  groundingSources?: unknown;
  aiModel?: unknown;
  batchId?: unknown;
  sourceOrigin?: unknown;
  featured?: unknown;
}

export function normalizeCaseStudyInput(
  input: RawCaseStudyInput,
  defaults?: {
    id?: string;
    sourceOrigin?: CaseStudyOrigin;
    aiModel?: string;
    batchId?: string;
  },
): IndieCaseStudy {
  const productName = String(input.productName ?? '').trim().slice(0, 100);
  const founderName = String(input.founderName ?? '').trim().slice(0, 80);
  const title = String(input.title ?? '').trim().slice(0, 180);
  const markdownContent = String(input.markdownContent ?? '').trim().slice(0, 40_000);

  if (!productName) {
    throw new Error('productName is required.');
  }
  if (!founderName) {
    throw new Error('founderName is required.');
  }
  if (!title || title.length < 6) {
    throw new Error('title must be at least 6 characters.');
  }
  if (!markdownContent || markdownContent.length < 80) {
    throw new Error('markdownContent must be at least 80 characters.');
  }

  const rawPlatform = String(input.platform ?? 'ios').toLowerCase();
  const platform: CaseStudyPlatform =
    rawPlatform === 'ios' ||
    rawPlatform === 'android' ||
    rawPlatform === 'cross_platform' ||
    rawPlatform === 'web_mobile'
      ? rawPlatform
      : 'ios';

  const rawMonetization = String(input.monetizationModel ?? 'paid_upfront').toLowerCase();
  const monetizationModel: CaseStudyMonetization =
    rawMonetization === 'paid_upfront' ||
    rawMonetization === 'subscription' ||
    rawMonetization === 'hybrid' ||
    rawMonetization === 'lifetime'
      ? rawMonetization
      : 'paid_upfront';

  const rawOrigin = String(
    input.sourceOrigin ?? defaults?.sourceOrigin ?? 'api_upload',
  ).toLowerCase();
  const sourceOrigin: CaseStudyOrigin =
    rawOrigin === 'scheduled_4h' ||
    rawOrigin === 'manual_batch' ||
    rawOrigin === 'api_upload' ||
    rawOrigin === 'editorial'
      ? rawOrigin
      : 'api_upload';

  const revenueLabel =
    String(input.revenueLabel ?? '$10K MRR').trim().slice(0, 48) || '$10K MRR';
  const explicitRev = Number(input.monthlyRevenueUsd);
  const monthlyRevenueUsd =
    Number.isFinite(explicitRev) && explicitRev > 0
      ? Math.round(explicitRev)
      : parseRevenueUsd(revenueLabel, 8000);

  const rawUrl = String(input.productUrl ?? '').trim();
  const productUrl = isSafeHttpUrl(rawUrl) ? rawUrl : '';

  const toStringArray = (val: unknown, max: number, itemMaxLen = 180): string[] => {
    if (!Array.isArray(val)) return [];
    return val
      .map((item) => String(item ?? '').trim().slice(0, itemMaxLen))
      .filter(Boolean)
      .slice(0, max);
  };

  const groundingSources: GroundingSource[] = Array.isArray(input.groundingSources)
    ? input.groundingSources
        .map((s) => {
          const rec = s as { title?: unknown; uri?: unknown };
          return {
            title: String(rec?.title ?? '').trim().slice(0, 140),
            uri: String(rec?.uri ?? '').trim(),
          };
        })
        .filter((s) => s.title && isSafeHttpUrl(s.uri))
        .slice(0, 8)
    : [];

  const nowIso = new Date().toISOString();
  const slug = slugifyCaseStudy(productName, founderName);

  const cleanHandle = String(input.founderHandle ?? '').trim().slice(0, 48);
  const founderHandle = cleanHandle
    ? cleanHandle.startsWith('@')
      ? cleanHandle
      : `@${cleanHandle}`
    : `@${founderName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'indie'}`;

  return {
    id: defaults?.id || `case_${slug.slice(0, 24)}_${Date.now().toString(36)}`,
    slug,
    title,
    subtitle:
      String(input.subtitle ?? '').trim().slice(0, 240) ||
      `How ${founderName} built ${productName} into a ${revenueLabel} independent software business.`,
    founderName,
    founderHandle,
    founderLocation:
      String(input.founderLocation ?? 'Remote / Global').trim().slice(0, 60) ||
      'Remote / Global',
    productName,
    productUrl,
    platform,
    category:
      String(input.category ?? 'Productivity').trim().slice(0, 50) || 'Productivity',
    revenueLabel,
    monthlyRevenueUsd,
    monetizationModel,
    buildTimeLabel:
      String(input.buildTimeLabel ?? '4 weeks MVP').trim().slice(0, 48) || '4 weeks MVP',
    teamSize: String(input.teamSize ?? 'Solo (1)').trim().slice(0, 32) || 'Solo (1)',
    techStack: toStringArray(input.techStack, 8, 40),
    summary:
      String(input.summary ?? '').trim().slice(0, 500) ||
      markdownContent
        .replace(/^#{1,6}\s*/gm, '')
        .replace(/[*`>]/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 240)
        .trim(),
    keyTakeaways: toStringArray(input.keyTakeaways, 5, 220),
    growthChannels: toStringArray(input.growthChannels, 5, 80),
    markdownContent,
    thinkingSummary: input.thinkingSummary
      ? String(input.thinkingSummary).trim().slice(0, 1200)
      : undefined,
    groundingSources,
    aiModel:
      String(input.aiModel ?? defaults?.aiModel ?? 'gemini-4-hydrogen (Thinking HIGH)')
        .trim()
        .slice(0, 80),
    batchId: input.batchId
      ? String(input.batchId).trim().slice(0, 60)
      : defaults?.batchId,
    sourceOrigin,
    status: 'published',
    readMinutes: Math.max(3, estimateReadMinutes(markdownContent)),
    viewCount: 1,
    featured: Boolean(input.featured),
    publishedAt: nowIso.slice(0, 10),
    createdAt: nowIso,
  };
}

export function deduplicateCaseCandidates<
  T extends { productName: string; founderName: string },
>(existingCases: ReadonlyArray<Pick<IndieCaseStudy, 'slug' | 'productName'>>, incoming: T[]): T[] {
  const existingSlugs = new Set(existingCases.map((c) => c.slug.toLowerCase()));
  const existingProducts = new Set(
    existingCases.map((c) => c.productName.trim().toLowerCase()),
  );
  const seenBatchProducts = new Set<string>();

  const unique: T[] = [];
  for (const item of incoming) {
    const prodKey = item.productName.trim().toLowerCase();
    const slugKey = slugifyCaseStudy(item.productName, item.founderName).toLowerCase();
    if (!prodKey) continue;
    if (
      existingProducts.has(prodKey) ||
      existingSlugs.has(slugKey) ||
      seenBatchProducts.has(prodKey)
    ) {
      continue;
    }
    seenBatchProducts.add(prodKey);
    unique.push(item);
  }
  return unique;
}

export function filterCaseStudies(
  cases: ReadonlyArray<IndieCaseStudy>,
  options: CaseStudyFilterOptions = {},
): IndieCaseStudy[] {
  const category = (options.category ?? 'all').trim();
  const platform = options.platform ?? 'all';
  const monetization = options.monetization ?? 'all';
  const q = (options.q ?? '').trim().toLowerCase();
  const sortBy = options.sortBy ?? 'newest';

  const filtered = cases.filter((item) => {
    if (item.status !== 'published') return false;
    if (category && category !== 'all' && item.category !== category) return false;
    if (platform !== 'all' && item.platform !== platform) return false;
    if (monetization !== 'all' && item.monetizationModel !== monetization) return false;
    if (q) {
      const hay = [
        item.title,
        item.subtitle,
        item.founderName,
        item.founderHandle,
        item.productName,
        item.category,
        item.summary,
        ...item.techStack,
        ...item.growthChannels,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'revenue') {
      return b.monthlyRevenueUsd - a.monthlyRevenueUsd || b.createdAt.localeCompare(a.createdAt);
    }
    if (sortBy === 'views') {
      return b.viewCount - a.viewCount || b.monthlyRevenueUsd - a.monthlyRevenueUsd;
    }
    return b.createdAt.localeCompare(a.createdAt) || b.monthlyRevenueUsd - a.monthlyRevenueUsd;
  });
}

export function computeCaseStudyMetrics(cases: ReadonlyArray<IndieCaseStudy>): {
  totalCases: number;
  combinedMonthlyRevenueUsd: number;
  soloFounderPct: number;
  avgMonthlyRevenueUsd: number;
  paidUpfrontOrLifetimePct: number;
  categories: string[];
} {
  const pub = cases.filter((c) => c.status === 'published');
  const totalCases = pub.length;
  const combinedMonthlyRevenueUsd = pub.reduce((acc, c) => acc + c.monthlyRevenueUsd, 0);
  const soloCount = pub.filter((c) => c.teamSize.toLowerCase().includes('solo') || c.teamSize.includes('1')).length;
  const upfrontCount = pub.filter(
    (c) => c.monetizationModel === 'paid_upfront' || c.monetizationModel === 'lifetime',
  ).length;
  const categories = Array.from(new Set(pub.map((c) => c.category))).sort((a, b) =>
    a.localeCompare(b),
  );

  return {
    totalCases,
    combinedMonthlyRevenueUsd,
    soloFounderPct: totalCases ? Math.round((soloCount / totalCases) * 100) : 0,
    avgMonthlyRevenueUsd: totalCases ? Math.round(combinedMonthlyRevenueUsd / totalCases) : 0,
    paidUpfrontOrLifetimePct: totalCases ? Math.round((upfrontCount / totalCases) * 100) : 0,
    categories,
  };
}
