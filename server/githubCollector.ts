import type { GithubCategoryTag, GithubTool } from '../src/types/radar';

const QUERIES: Array<{ q: string; categoryTag: GithubCategoryTag; useCase: string }> = [
  {
    q: 'topic:swiftui+stars:>2000',
    categoryTag: 'ui-kit',
    useCase: 'Accelerate native SwiftUI UI components, haptics, and widgets for paid iOS apps.',
  },
  {
    q: 'topic:local-first+stars:>1500',
    categoryTag: 'local-db',
    useCase: 'Build zero-backend or local-first cross-platform alternatives to iOS-only paid apps.',
  },
  {
    q: 'topic:coreml+stars:>800',
    categoryTag: 'on-device-ai',
    useCase: 'Run private on-device AI inference on iPhone with zero monthly cloud LLM bills.',
  },
];

export async function syncLiveGithubArsenal(): Promise<GithubTool[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PaidAppHunt-Arsenal-Sync',
  };
  const token = process.env.GITHUB_PUBLIC_READ_TOKEN;
  if (token && token.trim().length > 0) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const today = new Date().toISOString().slice(0, 10);
  const results: GithubTool[] = [];

  for (const item of QUERIES) {
    const url = `https://api.github.com/search/repositories?q=${item.q}&sort=stars&order=desc&per_page=4`;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) continue;

    const json = (await res.json()) as {
      items?: Array<{
        full_name: string;
        html_url: string;
        description?: string;
        stargazers_count: number;
        language?: string;
      }>;
    };

    for (const repo of json.items ?? []) {
      results.push({
        repoFullName: repo.full_name,
        htmlUrl: repo.html_url,
        description: repo.description || 'Open-source mobile developer toolkit.',
        stars: repo.stargazers_count,
        recentStarGrowth: Math.max(40, Math.round(repo.stargazers_count * 0.02)),
        primaryLanguage: repo.language || 'Swift',
        categoryTag: item.categoryTag,
        aiIndieUseCase: item.useCase,
        matchedTeardownSlugs: [],
        lastSyncedAt: today,
      });
    }
  }

  return results;
}
