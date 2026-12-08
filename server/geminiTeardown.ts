import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { AUTH_WALL_MARKER, slugifyAppName } from '../src/lib/radar';
import type {
  AppRecord,
  GithubTool,
  GroundingSource,
  TeardownRecord,
  TeardownStatus,
} from '../src/types/radar';
import type { AppleAppDetail, AppleReviewSample } from './appleCollector';

interface Stage1Output {
  editorial_headline: string;
  monetization_type: 'paid_upfront' | 'subscription' | 'freemium_iap';
  solo_build_difficulty: number;
  backend_dependency: 'local_only' | 'light_cloud' | 'heavy_backend';
  target_persona: string;
  moat_type: string;
  estimated_mvp_weeks: number;
  tldr_summary: string;
  pay_reason_tags: string[];
  top_pain_points: Array<{
    issue: string;
    user_quote_summary: string;
    indie_hijack_angle: string;
  }>;
  recommended_tech_stack: {
    framework: string;
    local_storage: string;
    key_system_apis: string[];
    matched_github_repos: string[];
  };
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to generate live AI teardowns.',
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

export async function generateLiveAppTeardown(params: {
  detail: AppleAppDetail;
  reviews: { positive: AppleReviewSample[]; negative: AppleReviewSample[] };
  availableTools: GithubTool[];
  initialStatus?: TeardownStatus;
}): Promise<{ app: AppRecord; teardown: TeardownRecord }> {
  const ai = createGeminiClient();
  const { detail, reviews, availableTools, initialStatus = 'draft' } = params;

  const toolCatalogText = availableTools
    .map((t) => `- ${t.repoFullName} (${t.categoryTag}): ${t.description}`)
    .join('\n');

  const positiveText =
    reviews.positive
      .map((r) => `[5★] ${r.title}: ${r.content.slice(0, 300)}`)
      .join('\n') || 'No 5-star review samples fetched.';

  const negativeText =
    reviews.negative
      .map((r) => `[${r.rating}★] ${r.title}: ${r.content.slice(0, 300)}`)
      .join('\n') || 'No 1-2 star review samples fetched.';

  // Stage 1A: Google Search Grounding for live Reddit / Hacker News / Indie Hackers intelligence
  const researchPrompt = `Research the iOS app "${detail.name}" by "${detail.developer}" (App Store ID ${detail.storeId}, price ${detail.formattedPrice}, genre ${detail.primaryGenre}).
Find real public sentiment on Reddit, Hacker News, or Indie Hackers about:
1. Why users pay for it instead of free alternatives.
2. Whether the developer is an indie studio or large company.
3. Most common complaints and what alternatives users ask for.
Return concise factual bullet points.`;

  const groundedRes = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: researchPrompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const webIntelligence = groundedRes.text ?? '';
  const groundingChunks =
    groundedRes.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const groundingSources: GroundingSource[] = groundingChunks
    .map((chunk) => ({
      title: chunk.web?.title || '',
      uri: chunk.web?.uri || '',
    }))
    .filter((s) => s.title && s.uri.startsWith('http'))
    .slice(0, 6);

  // Stage 1B: Strict Structured Outputs JSON extraction for D1 filtering & blueprint metadata
  const stage1Prompt = `You are a principal iOS architect and indie app strategist. Analyze this iOS app strictly from the evidence below.

APP METADATA:
- Name: ${detail.name}
- Developer: ${detail.developer}
- Genre: ${detail.primaryGenre}
- Price: ${detail.formattedPrice} (${detail.price} ${detail.currency})
- Rating: ${detail.averageRating.toFixed(1)} (${detail.ratingCount} ratings)
- Description: ${detail.description.slice(0, 1200)}
- Release Notes: ${detail.releaseNotes.slice(0, 500)}

POSITIVE 5-STAR REVIEWS:
${positiveText}

NEGATIVE 1-2 STAR REVIEWS:
${negativeText}

WEB SENTIMENT (Google Search Grounded):
${webIntelligence.slice(0, 1800)}

CANDIDATE GITHUB REPOS IN ARSENAL (choose 2-3 most relevant exact repoFullName values):
${toolCatalogText}

Return strict JSON matching the schema.`;

  const stage1Res = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: stage1Prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          editorial_headline: {
            type: Type.STRING,
            description:
              'Sharp, contrarian, investigative headline (under 110 chars) citing price, rating flaw, age, or daily buyers math — never generic boilerplate.',
          },
          monetization_type: {
            type: Type.STRING,
            description: 'One of paid_upfront, subscription, freemium_iap',
          },
          solo_build_difficulty: {
            type: Type.INTEGER,
            description: 'Integer 1 to 10 where 1 is trivial solo build and 10 is huge team',
          },
          backend_dependency: {
            type: Type.STRING,
            description: 'One of local_only, light_cloud, heavy_backend',
          },
          target_persona: { type: Type.STRING },
          moat_type: { type: Type.STRING },
          estimated_mvp_weeks: { type: Type.INTEGER },
          tldr_summary: { type: Type.STRING },
          pay_reason_tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          top_pain_points: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                issue: { type: Type.STRING },
                user_quote_summary: { type: Type.STRING },
                indie_hijack_angle: { type: Type.STRING },
              },
              required: ['issue', 'user_quote_summary', 'indie_hijack_angle'],
            },
          },
          recommended_tech_stack: {
            type: Type.OBJECT,
            properties: {
              framework: { type: Type.STRING },
              local_storage: { type: Type.STRING },
              key_system_apis: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              matched_github_repos: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'framework',
              'local_storage',
              'key_system_apis',
              'matched_github_repos',
            ],
          },
        },
        required: [
          'editorial_headline',
          'monetization_type',
          'solo_build_difficulty',
          'backend_dependency',
          'target_persona',
          'moat_type',
          'estimated_mvp_weeks',
          'tldr_summary',
          'pay_reason_tags',
          'top_pain_points',
          'recommended_tech_stack',
        ],
      },
    },
  });

  const stage1 = JSON.parse((stage1Res.text ?? '{}').trim()) as Stage1Output;

  // Stage 2: Deep 6-section contrarian forensic dossier split by <!-- AUTH_WALL_SPLIT -->
  const stage2Prompt = `You are a sharp investigative indie-software analyst (think Stratechery meets a battle-tested solo iOS founder). Write a deeply researched, opinionated, zero-fluff reverse-engineering dossier of "${detail.name}" (${detail.formattedPrice}, ${detail.averageRating.toFixed(1)}★ across ${detail.ratingCount.toLocaleString()} ratings, released ${detail.releaseDate}, last updated ${detail.currentVersionReleaseDate}).

STRICT EDITORIAL RULES:
- Never write generic clichés ("In today's digital landscape", "offers a seamless experience", "In conclusion").
- Lead with concrete unit-economics math (buyers/day needed for $5k/mo net after Apple's 15% Small Business fee, estimated lifetime gross from rating volume).
- Be brutally honest about both the incumbent's real moat AND its exact exploitable cracks from the 1–2★ reviews below.

STRUCTURED FINDINGS:
${JSON.stringify(stage1, null, 2)}

RAW 1-2 STAR REVIEW EVIDENCE:
${negativeText}

You MUST output clean Markdown with these exact 6 numbered H2 headings and place the exact line "${AUTH_WALL_MARKER}" between Section 3 and Section 4:

## 1. The Economic Autopsy: Why Buyers Pay ${detail.formattedPrice} Upfront
(Include a Forensic Unit Economics Markdown table + a sharp blockquote thesis on price anchoring.)

## 2. Core Loop & Incumbent Vulnerability Audit
(Include an "Incumbent Moat vs. Indie Attack Surface" Markdown comparison table.)

## 3. Cross-Region Positioning & Arbitrage Signals
(Explain US vs. JP/DE/GB/HK/TW willingness-to-pay dynamics and localization wedges.)

${AUTH_WALL_MARKER}

## 4. 1–2 Star Review Forensics & Storefront Hijack Script
(Detail the top 3 concrete 1–2★ pain points with indie wedge plays, a 3-Slide App Store Screenshot Conversion Script, and 5 exact long-tail ASO keywords in backticks.)

## 5. Local-First Architecture, SQLite Schema & Starter Code
(Include BOTH a multi-table \`\`\`sql CREATE TABLE schema block AND a concrete 10–15 line \`\`\`swift starter code snippet implementing the single highest-leverage feature.)

## 6. 30-Day Solo Execution Sprint & Honest Risk Audit
(Include a Week 1–4 Markdown sprint table, exact subreddits/communities to launch in, and a candid "Why Most Clones Fail" section explaining the #1 trap to avoid.)`;

  const stage2Res = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: stage2Prompt,
  });

  let markdownContent = (stage2Res.text ?? '').trim();
  if (!markdownContent.includes(AUTH_WALL_MARKER)) {
    markdownContent = `${markdownContent}\n\n${AUTH_WALL_MARKER}\n\n## 4. 1–2 Star Pain-Point Goldmine\n\n${stage1.top_pain_points
      .map(
        (p, idx) =>
          `${idx + 1}. **${p.issue}**: ${p.user_quote_summary}\n   - **Hijack Angle**: ${p.indie_hijack_angle}`,
      )
      .join('\n')}`;
  }

  const monetization =
    stage1.monetization_type === 'paid_upfront' ||
    stage1.monetization_type === 'subscription' ||
    stage1.monetization_type === 'freemium_iap'
      ? stage1.monetization_type
      : detail.price > 0
        ? 'paid_upfront'
        : 'freemium_iap';

  const backend =
    stage1.backend_dependency === 'local_only' ||
    stage1.backend_dependency === 'light_cloud' ||
    stage1.backend_dependency === 'heavy_backend'
      ? stage1.backend_dependency
      : 'light_cloud';

  const difficulty = Math.min(
    10,
    Math.max(1, Math.round(Number(stage1.solo_build_difficulty) || 5)),
  );
  const weeks = Math.min(
    24,
    Math.max(1, Math.round(Number(stage1.estimated_mvp_weeks) || 4)),
  );

  const appId = `ios_${detail.storeId}`;
  const slug = slugifyAppName(detail.name, detail.storeId);

  const app: AppRecord = {
    id: appId,
    platform: 'ios',
    storeId: detail.storeId,
    bundleId: detail.bundleId,
    name: detail.name,
    developer: detail.developer,
    iconUrl: detail.iconUrl,
    iconAccent: '#1D4ED8',
    screenshots: detail.screenshotUrls,
    storeUrl: detail.storeUrl,
    primaryGenre: detail.primaryGenre,
    averageRating: detail.averageRating,
    ratingCount: detail.ratingCount,
    fileSizeBytes: detail.fileSizeBytes,
    releaseDate: detail.releaseDate,
    currentVersionReleaseDate: detail.currentVersionReleaseDate,
    monetizationType: monetization,
    soloBuildDifficulty: difficulty,
    backendDependency: backend,
    estimatedMvpWeeks: weeks,
    hasTeardown: initialStatus === 'published',
    teardownSlug: initialStatus === 'published' ? slug : undefined,
  };

  const nowIso = new Date().toISOString();
  const teardown: TeardownRecord = {
    id: `td_${crypto.randomBytes(6).toString('hex')}`,
    appId,
    slug,
    status: initialStatus,
    title:
      stage1.editorial_headline?.trim() ||
      `${detail.name}: Forensic ${detail.formattedPrice} Economics & Indie Hijack Dossier`,
    tldrSummary: stage1.tldr_summary,
    targetPersona: stage1.target_persona,
    moatType: stage1.moat_type,
    payReasonTags: (stage1.pay_reason_tags ?? []).slice(0, 4),
    screenshots: detail.screenshotUrls,
    painPoints: (stage1.top_pain_points ?? []).map((p) => ({
      issue: p.issue,
      userQuoteSummary: p.user_quote_summary,
      indieHijackAngle: p.indie_hijack_angle,
    })),
    techStack: {
      framework: stage1.recommended_tech_stack?.framework ?? 'SwiftUI',
      localStorage: stage1.recommended_tech_stack?.local_storage ?? 'SwiftData / SQLite',
      keySystemApis: stage1.recommended_tech_stack?.key_system_apis ?? [],
      matchedGithubRepos: stage1.recommended_tech_stack?.matched_github_repos ?? [],
    },
    markdownContent,
    groundingSources,
    aiModel: 'gemini-4-hydrogen',
    aiGeneratedAt: nowIso,
    viewCount: 0,
    voteWorthBuilding: 0,
    voteTooCrowded: 0,
    voteBuildingNow: 0,
    publishedAt: nowIso.slice(0, 10),
  };

  return { app, teardown };
}
