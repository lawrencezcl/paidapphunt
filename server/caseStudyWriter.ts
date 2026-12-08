import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CASE_BATCH_SIZE,
  CASE_CATEGORIES,
  deduplicateCaseCandidates,
  normalizeCaseStudyInput,
  parseRevenueUsd,
  type RawCaseStudyInput,
} from '../src/lib/caseStudies';
import { computeNextFourHourSlot, SCAN_INTERVAL_MS } from '../src/lib/scheduler';
import type {
  CasePipelineStatusResponse,
  CaseStudyBatchRun,
  GroundingSource,
  IndieCaseStudy,
} from '../src/types/radar';
import { radarStore } from './store';

const THINKING_MODEL = 'gemini-4-hydrogen';
const THINKING_MODEL_LABEL = 'gemini-4-hydrogen (Thinking HIGH)';

const SEARCH_THEMES = [
  {
    name: 'Paid iOS & macOS Solo Utility Apps',
    queryPrompt:
      'Find real, documented indie developer success stories of solo or 2-person developers who built profitable paid iOS or macOS utility apps (productivity, camera, weather, audio, menu bar, Apple Watch) with reported MRR, ARR, or download revenue.',
  },
  {
    name: 'Local-First & On-Device AI Indie Apps',
    queryPrompt:
      'Find real indie developer case studies of solo founders building profitable local-first or AI-powered mobile/desktop tools (transcription, photo editing, writing, developer utilities, CoreML/Swift/Flutter) with concrete revenue milestones.',
  },
  {
    name: 'Android Paid Utilities & Power-User Tools',
    queryPrompt:
      'Find real indie Android developer success stories on Google Play (paid upfront apps, trial + unlocker keys, automation, customization, finance, offline tools) with verified founder names and monetization lessons.',
  },
  {
    name: 'Bootstrapped Mobile Subscriptions & Hybrid Lifetime Apps',
    queryPrompt:
      'Find real indie mobile app founders who scaled subscription or hybrid lifetime iOS/Android apps from $0 to $5K-$100K MRR (habit trackers, fitness, language learning, journaling, personal finance) via ASO, TikTok, or Build-in-Public.',
  },
  {
    name: 'Indie App Portfolio & Micro-Tool Builders',
    queryPrompt:
      'Find real solo developers who built profitable portfolios of multiple small paid mobile or developer apps, cross-promoting apps to generate sustainable $5K-$50K/month independent income.',
  },
  {
    name: 'Creator, Photography & Hardware Companion Indie Apps',
    queryPrompt:
      'Find real indie developer success stories building niche apps for photographers, musicians, cyclists, pilots, gamers, or Apple Watch/iPad Pencil enthusiasts with high willingness to pay.',
  },
] as const;

let activeBatchPromise: Promise<{
  run: CaseStudyBatchRun;
  published: IndieCaseStudy[];
}> | null = null;
let themeCursor = 0;
let caseSchedulerTimeout: ReturnType<typeof setTimeout> | null = null;
let caseSchedulerInterval: ReturnType<typeof setInterval> | null = null;

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run the live Search & Thinking-API Case Writer.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const r = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = r.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim();
    if (uri && title && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title, uri });
    }
  }
  return sources.slice(0, 8);
}

interface DiscoveredCaseCandidate {
  founderName: string;
  founderHandle: string;
  founderLocation: string;
  productName: string;
  productUrl: string;
  platform: 'ios' | 'android' | 'cross_platform' | 'web_mobile';
  category: string;
  revenueLabel: string;
  monetizationModel: 'paid_upfront' | 'subscription' | 'hybrid' | 'lifetime';
  buildTimeLabel: string;
  teamSize: string;
  techStack: string[];
  rawBrief: string;
  sourceHints: string[];
}

export function isCaseBatchInProgress(): boolean {
  return activeBatchPromise !== null;
}

export function getLiveCasePipelineStatus(): CasePipelineStatusResponse {
  return radarStore.getCasePipelineStatus(isCaseBatchInProgress());
}

/**
 * Uses Gemini Thinking API (ThinkingLevel.HIGH) to polish and expand any raw indie developer case
 * draft/sample into a deep, 5-section publication-ready editorial article.
 */
export async function polishCaseStudyWithThinking(
  rawInput: RawCaseStudyInput & { rawNotes?: unknown },
  options?: {
    sourceOrigin?: IndieCaseStudy['sourceOrigin'];
    batchId?: string;
    groundingSources?: GroundingSource[];
  },
): Promise<IndieCaseStudy> {
  const ai = createGeminiClient();
  const productName = String(rawInput.productName ?? '').trim();
  const founderName = String(rawInput.founderName ?? '').trim();
  const rawNotes = String(rawInput.rawNotes ?? rawInput.markdownContent ?? rawInput.summary ?? '').trim();

  if (!productName || !founderName) {
    throw new Error('productName and founderName are required for Thinking API polishing.');
  }

  const prompt = `You are the Senior Managing Editor of PaidAppHunt, a premier intelligence publication for independent mobile & desktop app founders.

Use deep chain-of-thought reasoning to polish, fact-structure, and write a comprehensive, deeply actionable Indie Developer Success Case Study.

INPUT CASE SAMPLE:
- Product Name: ${productName}
- Founder: ${founderName} (${String(rawInput.founderHandle ?? '')})
- Location: ${String(rawInput.founderLocation ?? 'Global')}
- Platform: ${String(rawInput.platform ?? 'ios')}
- Category: ${String(rawInput.category ?? 'Productivity')}
- Reported Revenue / Traction: ${String(rawInput.revenueLabel ?? '$10K+ MRR')}
- Monetization Model: ${String(rawInput.monetizationModel ?? 'paid_upfront')}
- Build Time / Team Size: ${String(rawInput.buildTimeLabel ?? '4-8 weeks MVP')} / ${String(rawInput.teamSize ?? 'Solo (1)')}
- Tech Stack Hints: ${Array.isArray(rawInput.techStack) ? rawInput.techStack.join(', ') : 'Native / Local-first'}
- Product URL: ${String(rawInput.productUrl ?? '')}
- Raw Notes / Draft / Source Context:
${rawNotes || 'Analyze the product positioning, monetization strategy, zero-CAC distribution loop, technical architecture, and actionable lessons for solo developers.'}

WRITING REQUIREMENTS:
1. Produce a crisp, high-signal magazine headline (title) and analytical deck (subtitle).
2. Write markdownContent (700–1,100 words) with EXACTLY these 5 markdown sections:
   ## 1. Origin: The Market Wedge & Problem Discovery
   ## 2. Monetization Math & Unit Economics (include a concise Markdown comparison table!)
   ## 3. Distribution Playbook & Cold-Start Acquisition
   ## 4. Technical Architecture & Solo Leverage
   ## 5. Actionable Playbook for Indie Developers
3. Provide 3–4 sharp, concrete keyTakeaways (no fluff).
4. Provide 3–4 concrete growthChannels and 3–6 accurate techStack items.
5. Provide thinkingSummary (2–3 sentences summarizing the editorial reasoning and key economic thesis distilled by the Thinking model).
6. Stay strictly grounded in realistic, verifiable product economics. Never fabricate fake quotes or invent fake URLs.`;

  const response = await ai.models.generateContent({
    model: THINKING_MODEL,
    contents: prompt,
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.HIGH,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          summary: { type: Type.STRING },
          category: { type: Type.STRING },
          revenueLabel: { type: Type.STRING },
          monthlyRevenueUsd: { type: Type.NUMBER },
          buildTimeLabel: { type: Type.STRING },
          teamSize: { type: Type.STRING },
          techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
          keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
          growthChannels: { type: Type.ARRAY, items: { type: Type.STRING } },
          markdownContent: { type: Type.STRING },
          thinkingSummary: { type: Type.STRING },
        },
        required: [
          'title',
          'subtitle',
          'summary',
          'markdownContent',
          'keyTakeaways',
          'growthChannels',
          'thinkingSummary',
        ],
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error('Thinking API returned an empty response while polishing case study.');
  }
  const parsed = JSON.parse(text) as Record<string, unknown>;

  const mergedSources: GroundingSource[] = [
    ...(options?.groundingSources ?? []),
    ...(Array.isArray(rawInput.groundingSources)
      ? (rawInput.groundingSources as GroundingSource[])
      : []),
  ];

  const categoryVal = String(parsed.category || rawInput.category || 'Productivity');
  const cleanCategory = CASE_CATEGORIES.includes(
    categoryVal as (typeof CASE_CATEGORIES)[number],
  )
    ? categoryVal
    : String(rawInput.category || 'Productivity');

  const revLabel = String(parsed.revenueLabel || rawInput.revenueLabel || '$10K/mo');
  const revUsd =
    typeof parsed.monthlyRevenueUsd === 'number' && parsed.monthlyRevenueUsd > 0
      ? parsed.monthlyRevenueUsd
      : parseRevenueUsd(revLabel, 10000);

  return normalizeCaseStudyInput(
    {
      ...rawInput,
      title: parsed.title,
      subtitle: parsed.subtitle,
      summary: parsed.summary,
      category: cleanCategory,
      revenueLabel: revLabel,
      monthlyRevenueUsd: revUsd,
      buildTimeLabel: parsed.buildTimeLabel || rawInput.buildTimeLabel,
      teamSize: parsed.teamSize || rawInput.teamSize,
      techStack:
        Array.isArray(parsed.techStack) && parsed.techStack.length > 0
          ? parsed.techStack
          : rawInput.techStack,
      keyTakeaways: parsed.keyTakeaways,
      growthChannels: parsed.growthChannels,
      markdownContent: parsed.markdownContent,
      thinkingSummary: parsed.thinkingSummary,
      groundingSources: mergedSources,
    },
    {
      sourceOrigin: options?.sourceOrigin ?? 'api_upload',
      aiModel: THINKING_MODEL_LABEL,
      batchId: options?.batchId,
    },
  );
}

/**
 * Stage 1 & 2: Live Google Search Grounding discovery of `targetCount` (default 10) real,
 * non-duplicate successful indie developer case samples.
 */
async function discoverCaseSamplesViaSearch(
  ai: GoogleGenAI,
  targetCount: number,
  searchTheme: { name: string; queryPrompt: string },
  existingProductNames: string[],
): Promise<{
  candidates: DiscoveredCaseCandidate[];
  groundingSources: GroundingSource[];
}> {
  const exclusionList = existingProductNames.slice(0, 60).join(', ');
  const requestCount = Math.min(14, targetCount + 2);

  // Stage 1: Grounded web search using Google Search tool
  const searchPrompt = `Research and list ${requestCount} REAL, documented successful independent/solo developer app case studies matching this theme:
Theme: ${searchTheme.name}
Focus: ${searchTheme.queryPrompt}

CRITICAL RULES:
- Every app and founder MUST be real and verifiable (e.g., documented on Indie Hackers, X/Twitter, Substack, RevenueCat blog, Hacker News, MacStories, or founder blogs).
- DO NOT repeat any of these already-published products: ${exclusionList || 'None'}.
- For each of the ${requestCount} cases, write down: Product Name, Founder Name & Handle, Location, Platform (ios / android / cross_platform / web_mobile), Category, Reported Revenue (MRR or ARR or total sales), Monetization Model (paid_upfront / subscription / hybrid / lifetime), MVP Build Time, Team Size, Core Tech Stack, Official Product URL, and a dense factual brief covering origin story, pricing, distribution channel, and key lesson.`;

  const searchRes = await ai.models.generateContent({
    model: THINKING_MODEL,
    contents: searchPrompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const researchNotes = searchRes.text?.trim() ?? '';
  const groundingSources = extractGroundingSources(searchRes);

  if (!researchNotes || researchNotes.length < 120) {
    throw new Error('Google Search discovery returned insufficient case study samples.');
  }

  // Stage 2: Extract clean structured JSON array of candidates from grounded research notes
  const extractPrompt = `Extract up to ${requestCount} distinct, structured indie developer case study candidates from the following grounded web research notes.
Exclude any product in this already-published list: ${exclusionList || 'None'}.

RESEARCH NOTES:
${researchNotes}

Return strictly valid JSON matching the schema. Allowed categories: ${CASE_CATEGORIES.join(', ')}.`;

  const extractRes = await ai.models.generateContent({
    model: THINKING_MODEL,
    contents: extractPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          candidates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                founderName: { type: Type.STRING },
                founderHandle: { type: Type.STRING },
                founderLocation: { type: Type.STRING },
                productName: { type: Type.STRING },
                productUrl: { type: Type.STRING },
                platform: {
                  type: Type.STRING,
                  enum: ['ios', 'android', 'cross_platform', 'web_mobile'],
                },
                category: { type: Type.STRING },
                revenueLabel: { type: Type.STRING },
                monetizationModel: {
                  type: Type.STRING,
                  enum: ['paid_upfront', 'subscription', 'hybrid', 'lifetime'],
                },
                buildTimeLabel: { type: Type.STRING },
                teamSize: { type: Type.STRING },
                techStack: { type: Type.ARRAY, items: { type: Type.STRING } },
                rawBrief: { type: Type.STRING },
                sourceHints: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'founderName',
                'productName',
                'platform',
                'category',
                'revenueLabel',
                'monetizationModel',
                'rawBrief',
              ],
            },
          },
        },
        required: ['candidates'],
      },
    },
  });

  const jsonText = extractRes.text;
  if (!jsonText) {
    throw new Error('Failed to structure discovered case study samples.');
  }
  const parsed = JSON.parse(jsonText) as { candidates?: DiscoveredCaseCandidate[] };
  return {
    candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
    groundingSources,
  };
}

/**
 * Full 4-Stage Automated Pipeline:
 * 1) Live Search Discovery -> 2) Deduplicate -> 3) Thinking-API Deep Polish & Write (10 cases/batch) -> 4) Auto-Upload to /cases.
 * Deduplicates concurrent callers cleanly. Never silently fabricates fake cases on API failure.
 */
export async function runCaseStudySearchAndWriteBatch(options?: {
  trigger?: CaseStudyBatchRun['trigger'];
  batchSize?: number;
  topicHint?: string;
}): Promise<{
  run: CaseStudyBatchRun;
  published: IndieCaseStudy[];
}> {
  if (activeBatchPromise) {
    return activeBatchPromise;
  }

  const trigger = options?.trigger ?? 'manual_batch';
  const targetCount = Math.min(10, Math.max(1, Number(options?.batchSize ?? CASE_BATCH_SIZE) || CASE_BATCH_SIZE));
  const topicHint = options?.topicHint?.trim();

  activeBatchPromise = (async () => {
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    const batchId = `casebatch_${crypto.randomBytes(5).toString('hex')}`;

    const baseTheme = SEARCH_THEMES[themeCursor % SEARCH_THEMES.length];
    themeCursor += 1;
    const activeTheme = topicHint
      ? {
          name: topicHint.slice(0, 80),
          queryPrompt: `Find real, documented successful indie developer case studies focusing on: ${topicHint}`,
        }
      : baseTheme;

    try {
      const ai = createGeminiClient();
      const existingCases = radarStore.getAllCaseStudiesSnapshot();
      const existingProducts = existingCases.map((c) => c.productName);

      // Stage 1 & 2: Search & extract unique candidates
      const { candidates, groundingSources } = await discoverCaseSamplesViaSearch(
        ai,
        targetCount,
        activeTheme,
        existingProducts,
      );

      const uniqueCandidates = deduplicateCaseCandidates(existingCases, candidates).slice(
        0,
        targetCount,
      );

      if (uniqueCandidates.length === 0) {
        throw new Error(
          'Search returned only already-published case studies. Try a different topic hint on the next run.',
        );
      }

      // Stage 3: Chain-of-Thought Thinking API Deep Writing & Polishing (2 concurrent workers)
      const polishedCases: IndieCaseStudy[] = [];
      const workerErrors: string[] = [];

      for (let i = 0; i < uniqueCandidates.length; i += 2) {
        const chunk = uniqueCandidates.slice(i, i + 2);
        const results = await Promise.allSettled(
          chunk.map((cand) =>
            polishCaseStudyWithThinking(
              {
                founderName: cand.founderName,
                founderHandle: cand.founderHandle,
                founderLocation: cand.founderLocation,
                productName: cand.productName,
                productUrl: cand.productUrl,
                platform: cand.platform,
                category: cand.category,
                revenueLabel: cand.revenueLabel,
                monetizationModel: cand.monetizationModel,
                buildTimeLabel: cand.buildTimeLabel,
                teamSize: cand.teamSize,
                techStack: cand.techStack,
                rawNotes: cand.rawBrief,
                featured: i === 0,
              },
              {
                sourceOrigin: trigger === 'manual_batch' ? 'manual_batch' : 'scheduled_4h',
                batchId,
                groundingSources,
              },
            ),
          ),
        );

        for (const outcome of results) {
          if (outcome.status === 'fulfilled') {
            polishedCases.push(outcome.value);
          } else {
            workerErrors.push(
              outcome.reason instanceof Error
                ? outcome.reason.message
                : 'Thinking writer error',
            );
          }
        }
      }

      if (polishedCases.length === 0) {
        throw new Error(
          workerErrors[0] || 'Thinking API failed to polish discovered case studies.',
        );
      }

      // Stage 4: Auto-upload directly into /cases section
      const uploadResult = radarStore.upsertCaseStudies(
        polishedCases,
        trigger === 'manual_batch' ? 'admin-batch' : 'case-scheduler-4h',
      );

      const completedMs = Date.now();
      const completedAt = new Date(completedMs).toISOString();
      const status: CaseStudyBatchRun['status'] =
        uploadResult.items.length >= targetCount ? 'completed' : 'partial';

      const run: CaseStudyBatchRun = {
        id: batchId,
        trigger,
        status,
        startedAt,
        completedAt,
        durationMs: Math.max(1, completedMs - startedMs),
        targetCount,
        searchedCount: candidates.length,
        polishedCount: polishedCases.length,
        publishedCount: uploadResult.items.length,
        searchTheme: activeTheme.name,
        aiModel: THINKING_MODEL_LABEL,
        publishedSlugs: uploadResult.items.map((c) => c.slug),
        summary: `Searched ${candidates.length} samples · Thinking-API polished & uploaded ${uploadResult.items.length}/${targetCount} indie cases (${activeTheme.name}).`,
      };

      radarStore.recordCaseBatchRun(run);
      return { run, published: uploadResult.items };
    } catch (err) {
      const completedMs = Date.now();
      const message =
        err instanceof Error ? err.message : 'Case study search & write batch failed.';
      const failedRun: CaseStudyBatchRun = {
        id: batchId,
        trigger,
        status: 'failed',
        startedAt,
        completedAt: new Date(completedMs).toISOString(),
        durationMs: Math.max(1, completedMs - startedMs),
        targetCount,
        searchedCount: 0,
        polishedCount: 0,
        publishedCount: 0,
        searchTheme: activeTheme.name,
        aiModel: THINKING_MODEL_LABEL,
        publishedSlugs: [],
        summary: `Batch failed: ${message}`,
        error: message,
      };
      radarStore.recordCaseBatchRun(failedRun);
      throw err;
    }
  })();

  try {
    return await activeBatchPromise;
  } finally {
    activeBatchPromise = null;
  }
}

/**
 * Starts the 4-hour background Indie Case Studies AI Search + Thinking-API Writer scheduler
 * aligned to UTC 4-hour boundaries (00/04/08/12/16/20 UTC).
 */
export function startCaseStudyFourHourScheduler(): void {
  if (caseSchedulerTimeout || caseSchedulerInterval) return;

  const triggerIfEnabled = () => {
    const cfg = radarStore.getCasePipelineConfig();
    if (!cfg.autoBatchEnabled) return;
    if (!process.env.GEMINI_API_KEY?.trim()) {
      console.warn(
        '[4h-case-writer] Skipped scheduled 10-case batch because GEMINI_API_KEY is not set.',
      );
      return;
    }
    runCaseStudySearchAndWriteBatch({
      trigger: 'scheduled_4h',
      batchSize: CASE_BATCH_SIZE,
    }).catch((err) => {
      console.error('[4h-case-writer] Scheduled 10-case batch failed:', err);
    });
  };

  const nextIso = computeNextFourHourSlot(Date.now());
  // Offset by +90s after the 4h market scanner so Apple RSS + Gemini batches never contend
  const delayMs = Math.max(15_000, Date.parse(nextIso) - Date.now() + 90_000);

  caseSchedulerTimeout = setTimeout(() => {
    triggerIfEnabled();
    caseSchedulerInterval = setInterval(() => {
      triggerIfEnabled();
    }, SCAN_INTERVAL_MS);
  }, delayMs);
}
