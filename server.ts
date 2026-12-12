import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  estimateReadMinutes,
  isChartType,
  isCountryCode,
  splitTeardownMarkdown,
} from './src/lib/radar';
import {
  buildCaseStudySeo,
  buildStaticRouteSeo,
  buildTeardownSeo,
  DEFAULT_SITE_URL,
  injectSeoIntoHtml,
} from './src/lib/seo';
import {
  buildCaseArticle,
  buildMarketPageDocument,
  buildStaticArticle,
  buildTeardownArticle,
} from './src/lib/staticContent';
import { CASE_BATCH_SIZE, normalizeCaseStudyInput } from './src/lib/caseStudies';
import type {
  CaseStudyMonetization,
  CaseStudyPlatform,
  CountryCode,
  PlatformFilter,
  VoteType,
} from './src/types/radar';
import {
  fetchAppleReviews,
  fetchLiveAppleChart,
  lookupAppleApp,
} from './server/appleCollector';
import {
  getLiveCasePipelineStatus,
  polishCaseStudyWithThinking,
  runCaseStudySearchAndWriteBatch,
  startCaseStudyFourHourScheduler,
} from './server/caseStudyWriter';
import { generateLiveAppTeardown } from './server/geminiTeardown';
import { syncLiveGithubArsenal } from './server/githubCollector';
import {
  getLiveScannerStatus,
  runFullMarketScan,
  startFourHourScheduler,
} from './server/scanner';
import { radarStore } from './server/store';

function extractBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function isVoteType(value: unknown): value is VoteType {
  return (
    value === 'worth_building' ||
    value === 'too_crowded' ||
    value === 'building_now'
  );
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '1mb' }));

  // 1. Global Paid Chart Radar (iOS + Android)
  app.get('/api/charts', (req, res) => {
    const countryParam = String(req.query.country || 'us').toLowerCase();
    const chartTypeParam = String(req.query.chartType || 'top_paid').toLowerCase();
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const country: CountryCode = isCountryCode(countryParam) ? countryParam : 'us';
    const chartType = isChartType(chartTypeParam) ? chartTypeParam : 'top_paid';
    const platform: PlatformFilter =
      platformParam === 'ios' || platformParam === 'android' ? platformParam : 'all';

    const data = radarStore.getChartRows(country, chartType, platform);
    res.json({
      country,
      chartType,
      platform,
      ...data,
    });
  });

  // 1B. Six-Country Cross-Region Arbitrage Matrix (iOS + Android)
  app.get('/api/charts/matrix', (req, res) => {
    const chartTypeParam = String(req.query.chartType || 'top_paid').toLowerCase();
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const chartType = isChartType(chartTypeParam) ? chartTypeParam : 'top_paid';
    const platform: PlatformFilter =
      platformParam === 'ios' || platformParam === 'android' ? platformParam : 'all';
    const data = radarStore.getCrossCountryMatrix(chartType, platform);
    res.json({
      chartType,
      platform,
      ...data,
    });
  });

  // 1C. Executive Market Intelligence Big Screen (Aggregated across all 1,000 apps)
  app.get('/api/intelligence', (req, res) => {
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const countryParam = String(req.query.country || 'all').toLowerCase();
    const genre = String(req.query.genre || 'all');
    const platform: PlatformFilter =
      platformParam === 'ios' || platformParam === 'android' ? platformParam : 'all';
    const country: CountryCode | 'all' =
      countryParam !== 'all' && isCountryCode(countryParam) ? countryParam : 'all';
    res.json(radarStore.getIntelligence({ platform, country, genre }));
  });

  // 1D. Global Command Palette Quick Search across 1,000 iOS + Android Apps
  app.get('/api/search', (req, res) => {
    const q = String(req.query.q || '');
    const limit = Number(req.query.limit || 12) || 12;
    res.json({ results: radarStore.searchCatalog(q, limit) });
  });

  // 1E. Public Site Settings (Featured spotlight, Auth Wall toggle, Announcement)
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: radarStore.getSiteSettings() });
  });

  // 1F. 4-Hour Automated Market Intelligence Scanner Status & Trigger
  app.get('/api/scanner/status', (_req, res) => {
    res.json(getLiveScannerStatus());
  });

  app.post('/api/scanner/run', async (req, res) => {
    const cronHeader = String(req.headers['x-cron-secret'] || '').trim();
    const envCron = process.env.CRON_SECRET?.trim();
    const isCron = Boolean(envCron && cronHeader && cronHeader === envCron);
    const requestedTrigger = String(req.body?.trigger || '').toLowerCase();
    const trigger = isCron
      ? 'cron'
      : requestedTrigger === 'scheduled'
        ? 'scheduled'
        : 'manual';

    try {
      const run = await runFullMarketScan(trigger);
      res.json({
        run,
        status: getLiveScannerStatus(),
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Market intelligence scan failed: ${err.message}`
            : 'Unable to complete 6-market scan.',
      });
    }
  });

  // 1G. Indie Developer Success Case Studies & 4-Hour Search + Thinking-API Writer Pipeline
  app.get('/api/cases/pipeline/status', (_req, res) => {
    res.json(getLiveCasePipelineStatus());
  });

  app.get('/api/cases', (req, res) => {
    const category = String(req.query.category || 'all');
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const platform: CaseStudyPlatform | 'all' =
      platformParam === 'ios' ||
      platformParam === 'android' ||
      platformParam === 'cross_platform' ||
      platformParam === 'web_mobile'
        ? platformParam
        : 'all';
    const monParam = String(req.query.monetization || 'all').toLowerCase();
    const monetization: CaseStudyMonetization | 'all' =
      monParam === 'paid_upfront' ||
      monParam === 'subscription' ||
      monParam === 'hybrid' ||
      monParam === 'lifetime'
        ? monParam
        : 'all';
    const sortParam = String(req.query.sortBy || 'newest').toLowerCase();
    const sortBy =
      sortParam === 'revenue' || sortParam === 'views' ? sortParam : 'newest';
    const q = String(req.query.q || '');
    const page = Number(req.query.page || 1) || 1;
    const limit = Number(req.query.limit || 24) || 24;

    res.json(
      radarStore.listCaseStudies({
        category,
        platform,
        monetization,
        q,
        sortBy,
        page,
        limit,
      }),
    );
  });

  app.get('/api/cases/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const found = radarStore.getCaseStudyBySlug(slug);
    if (!found) {
      res.status(404).json({ error: 'Indie developer case study not found.' });
      return;
    }
    res.json(found);
  });

  app.post('/api/cases', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const polishWithThinking = Boolean(body.polishWithThinking);

    try {
      const normalized = polishWithThinking
        ? await polishCaseStudyWithThinking(body, { sourceOrigin: 'api_upload' })
        : normalizeCaseStudyInput(body, {
            sourceOrigin: 'api_upload',
            aiModel: String(body.aiModel || 'External API / Direct Upload'),
          });

      const saved = radarStore.upsertCaseStudies([normalized], 'case-api-upload');
      res.status(201).json({
        item: saved.items[0] ?? normalized,
        polishedWithThinking: polishWithThinking,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish case study.';
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/cases/batch-generate', async (req, res) => {
    const cronHeader = String(req.headers['x-cron-secret'] || '').trim();
    const envCron = process.env.CRON_SECRET?.trim();
    const isCron = Boolean(envCron && cronHeader && cronHeader === envCron);
    const reqTrigger = String(req.body?.trigger || '').toLowerCase();
    const trigger = isCron
      ? 'cron'
      : reqTrigger === 'scheduled_4h' || reqTrigger === 'scheduled'
        ? 'scheduled_4h'
        : reqTrigger === 'cron'
          ? 'cron'
          : 'manual_batch';
    const batchSize = Math.min(
      10,
      Math.max(1, Number(req.body?.batchSize ?? CASE_BATCH_SIZE) || CASE_BATCH_SIZE),
    );
    const topicHint =
      typeof req.body?.topicHint === 'string' ? req.body.topicHint.trim() : undefined;

    try {
      const { run, published } = await runCaseStudySearchAndWriteBatch({
        trigger,
        batchSize,
        topicHint,
      });
      res.status(201).json({
        run,
        published,
        status: getLiveCasePipelineStatus(),
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to run 10-case AI search & writing batch.';
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(status).json({
        error: msg,
        status: getLiveCasePipelineStatus(),
      });
    }
  });

  // 2. Live Apple RSS Sync (manual trigger or cron webhook)
  app.post('/api/charts/sync', async (req, res) => {
    const countryParam = String(req.body?.country || 'us').toLowerCase();
    const chartTypeParam = String(req.body?.chartType || 'top_paid').toLowerCase();
    if (!isCountryCode(countryParam) || !isChartType(chartTypeParam)) {
      res.status(400).json({ error: 'Invalid country or chartType.' });
      return;
    }

    try {
      const { apps, rankings } = await fetchLiveAppleChart(
        countryParam,
        chartTypeParam,
      );
      if (rankings.length > 0) {
        radarStore.upsertSyncedChart(countryParam, chartTypeParam, apps, rankings);
      }
      const data = radarStore.getChartRows(countryParam, chartTypeParam, 'all');
      res.json({
        syncedCount: rankings.length,
        country: countryParam,
        chartType: chartTypeParam,
        ...data,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Apple RSS sync unavailable right now: ${err.message}`
            : 'Unable to reach Apple RSS feed.',
      });
    }
  });

  // 3. List all Published Teardowns (Paginated across 1,000 iOS + Android apps)
  app.get('/api/teardowns', (req, res) => {
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const platform: PlatformFilter =
      platformParam === 'ios' || platformParam === 'android' ? platformParam : 'all';
    const genre = String(req.query.genre || 'all');
    const q = String(req.query.q || '');
    const onlyEasy = String(req.query.onlyEasy || '') === 'true';
    const savedRaw = String(req.query.savedIds || '').trim();
    const savedIds = savedRaw ? savedRaw.split(',').filter(Boolean) : undefined;
    const page = Number(req.query.page || 1) || 1;
    const limit = Number(req.query.limit || 24) || 24;

    const result = radarStore.listTeardowns({
      platform,
      genre,
      q,
      onlyEasy,
      savedIds,
      page,
      limit,
    });
    res.json(result);
  });

  // 4. Single Published Teardown Detail (server-enforced Auth Wall split!)
  app.get('/api/teardowns/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim();
    const found = radarStore.getTeardownBySlug(slug);
    if (!found) {
      res.status(404).json({ error: 'Teardown report not found.' });
      return;
    }

    const token = extractBearerToken(req);
    const user = radarStore.getUserByToken(token);
    const settings = radarStore.getSiteSettings();
    const unlocked = !settings.authWallEnabled || Boolean(user);
    const split = splitTeardownMarkdown(found.teardown.markdownContent);
    const userVote = user
      ? radarStore.getUserVote(user.id, found.teardown.id)
      : null;

    res.json({
      unlocked,
      userVote,
      app: found.app,
      crossRegionPrices: found.crossRegionPrices,
      comments: found.comments,
      matchedTools: unlocked
        ? found.matchedTools
        : found.matchedTools.map((t) => ({
            repoFullName: t.repoFullName,
            stars: t.stars,
            categoryTag: t.categoryTag,
            primaryLanguage: t.primaryLanguage,
          })),
      teardown: {
        id: found.teardown.id,
        appId: found.teardown.appId,
        slug: found.teardown.slug,
        status: found.teardown.status,
        title: found.teardown.title,
        tldrSummary: found.teardown.tldrSummary,
        targetPersona: found.teardown.targetPersona,
        moatType: found.teardown.moatType,
        payReasonTags: found.teardown.payReasonTags,
        screenshots: found.teardown.screenshots,
        readMinutes: estimateReadMinutes(found.teardown.markdownContent),
        groundingSources: found.teardown.groundingSources ?? [],
        viewCount: found.teardown.viewCount,
        voteWorthBuilding: found.teardown.voteWorthBuilding,
        voteTooCrowded: found.teardown.voteTooCrowded,
        voteBuildingNow: found.teardown.voteBuildingNow,
        publishedAt: found.teardown.publishedAt,
        publicMarkdown: split.publicMarkdown,
        hasGate: split.hasGate,
        // Strictly omit gated intelligence unless authenticated
        gatedMarkdown: unlocked ? split.gatedMarkdown : null,
        painPoints: unlocked ? found.teardown.painPoints : [],
        painPointCount: found.teardown.painPoints.length,
        techStack: unlocked ? found.teardown.techStack : null,
      },
    });
  });

  // 5. On-demand Live AI Teardown Generator (Apple Lookup + Reviews + Gemini Search Grounding)
  app.post('/api/teardowns/generate', async (req, res) => {
    const storeId = String(req.body?.storeId || '').trim();
    const countryParam = String(req.body?.country || 'us').toLowerCase();
    const country: CountryCode = isCountryCode(countryParam) ? countryParam : 'us';

    if (!/^\d{5,15}$/.test(storeId)) {
      res.status(400).json({
        error: 'Please enter a valid numeric iOS App Store ID (5–15 digits, e.g. 916366645).',
      });
      return;
    }

    try {
      const detail = await lookupAppleApp(storeId, country);
      const reviews = await fetchAppleReviews(storeId, country);
      const { tools } = radarStore.getGithubTools();

      const { app: generatedApp, teardown } = await generateLiveAppTeardown({
        detail,
        reviews,
        availableTools: tools,
        initialStatus: 'published',
      });

      radarStore.saveGeneratedTeardown(generatedApp, teardown);
      res.status(201).json({
        slug: teardown.slug,
        title: teardown.title,
        app: generatedApp,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate teardown.';
      res.status(500).json({ error: message });
    }
  });

  // 5B. Admin Authentication & Editorial Studio (Draft -> Review -> Publish)
  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const token = extractBearerToken(req);
    if (!radarStore.verifyAdminToken(token)) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    next();
  };

  app.get('/api/admin/status', (req, res) => {
    res.json(radarStore.getAdminStatus(extractBearerToken(req)));
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    try {
      const result = radarStore.bootstrapAdmin(String(req.body?.passcode || ''));
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Admin setup failed.',
      });
    }
  });

  app.post('/api/admin/login', (req, res) => {
    try {
      const result = radarStore.loginAdmin(String(req.body?.passcode || ''));
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid admin passcode.',
      });
    }
  });

  app.post('/api/admin/logout', (req, res) => {
    radarStore.revokeAdminToken(extractBearerToken(req));
    res.json({ ok: true });
  });

  app.get('/api/admin/teardowns', requireAdmin, (_req, res) => {
    res.json(radarStore.listAllTeardownsForAdmin());
  });

  app.post('/api/admin/analyze', requireAdmin, async (req, res) => {
    const storeId = String(req.body?.storeId || '').trim();
    const countryParam = String(req.body?.country || 'us').toLowerCase();
    const country: CountryCode = isCountryCode(countryParam) ? countryParam : 'us';

    if (!/^\d{5,15}$/.test(storeId)) {
      res.status(400).json({
        error: 'Please enter a valid numeric iOS App Store ID (5–15 digits, e.g. 885697368).',
      });
      return;
    }

    try {
      const detail = await lookupAppleApp(storeId, country);
      const reviews = await fetchAppleReviews(storeId, country);
      const { tools } = radarStore.getGithubTools();

      const { app: generatedApp, teardown } = await generateLiveAppTeardown({
        detail,
        reviews,
        availableTools: tools,
        initialStatus: 'draft',
      });

      radarStore.saveGeneratedTeardown(generatedApp, teardown);
      const saved = radarStore.listAllTeardownsForAdmin().teardowns.find(
        (t) => t.appId === generatedApp.id,
      );
      res.status(201).json({
        teardown: saved ?? { ...teardown, app: generatedApp },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI analysis failed.',
      });
    }
  });

  app.patch('/api/admin/teardowns/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const updated = radarStore.updateTeardownByAdmin(id, {
      status: req.body?.status,
      title: req.body?.title,
      tldrSummary: req.body?.tldrSummary,
      targetPersona: req.body?.targetPersona,
      moatType: req.body?.moatType,
      payReasonTags: req.body?.payReasonTags,
      screenshots: req.body?.screenshots,
      markdownContent: req.body?.markdownContent,
      soloBuildDifficulty:
        req.body?.soloBuildDifficulty !== undefined
          ? Number(req.body.soloBuildDifficulty)
          : undefined,
      estimatedMvpWeeks:
        req.body?.estimatedMvpWeeks !== undefined
          ? Number(req.body.estimatedMvpWeeks)
          : undefined,
      backendDependency: req.body?.backendDependency,
    });

    if (!updated) {
      res.status(404).json({ error: 'Teardown not found.' });
      return;
    }
    res.json({ teardown: updated });
  });

  app.post('/api/admin/teardowns/:id/refresh-screenshots', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const existing = radarStore.getTeardownForAdminById(id);
    if (!existing) {
      res.status(404).json({ error: 'Teardown not found.' });
      return;
    }

    const countryParam = String(req.body?.country || 'us').toLowerCase();
    const country: CountryCode = isCountryCode(countryParam) ? countryParam : 'us';

    try {
      const detail = await lookupAppleApp(existing.app.storeId, country);
      const updated = radarStore.refreshTeardownScreenshots(
        id,
        detail.screenshotUrls,
        detail.iconUrl,
      );
      res.json({
        teardown: updated,
        fetchedCount: detail.screenshotUrls.length,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Unable to fetch Apple screenshots: ${err.message}`
            : 'Unable to fetch Apple screenshots.',
      });
    }
  });

  app.delete('/api/admin/teardowns/:id', requireAdmin, (req, res) => {
    const ok = radarStore.deleteTeardownByAdmin(String(req.params.id || '').trim());
    if (!ok) {
      res.status(404).json({ error: 'Teardown not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Enterprise Admin Operations: Overview, Catalog CRUD, Promote, Community Moderation, Arsenal, Settings
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json(radarStore.getAdminOverview());
  });

  app.get('/api/admin/catalog', requireAdmin, (req, res) => {
    const platformParam = String(req.query.platform || 'all').toLowerCase();
    const platform: PlatformFilter =
      platformParam === 'ios' || platformParam === 'android' ? platformParam : 'all';
    const backendParam = String(req.query.backend || 'all');
    const backend =
      backendParam === 'local_only' ||
      backendParam === 'light_cloud' ||
      backendParam === 'heavy_backend'
        ? backendParam
        : 'all';
    res.json(
      radarStore.listCatalogForAdmin({
        platform,
        genre: String(req.query.genre || 'all'),
        q: String(req.query.q || ''),
        backend,
        page: Number(req.query.page || 1) || 1,
        limit: Number(req.query.limit || 25) || 25,
      }),
    );
  });

  app.patch('/api/admin/apps/:id', requireAdmin, (req, res) => {
    const updated = radarStore.updateAppByAdmin(String(req.params.id || '').trim(), {
      soloBuildDifficulty:
        req.body?.soloBuildDifficulty !== undefined
          ? Number(req.body.soloBuildDifficulty)
          : undefined,
      estimatedMvpWeeks:
        req.body?.estimatedMvpWeeks !== undefined
          ? Number(req.body.estimatedMvpWeeks)
          : undefined,
      backendDependency: req.body?.backendDependency,
      monetizationType: req.body?.monetizationType,
      primaryGenre: req.body?.primaryGenre,
      descriptionSnippet: req.body?.descriptionSnippet,
      priceUsd:
        req.body?.priceUsd !== undefined ? Number(req.body.priceUsd) : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'App not found.' });
      return;
    }
    res.json({ app: updated });
  });

  app.post('/api/admin/apps/bulk', requireAdmin, (req, res) => {
    const appIds = Array.isArray(req.body?.appIds)
      ? req.body.appIds.map((id: unknown) => String(id))
      : [];
    if (!appIds.length) {
      res.status(400).json({ error: 'Select at least one app.' });
      return;
    }
    const updatedCount = radarStore.bulkUpdateAppsByAdmin(appIds, {
      backendDependency: req.body?.backendDependency,
      soloBuildDifficulty:
        req.body?.soloBuildDifficulty !== undefined
          ? Number(req.body.soloBuildDifficulty)
          : undefined,
    });
    res.json({ updatedCount });
  });

  app.post('/api/admin/teardowns/promote', requireAdmin, (req, res) => {
    const appId = String(req.body?.appId || '').trim();
    const promoted = radarStore.promoteCatalogAppToEditorial(appId);
    if (!promoted) {
      res.status(404).json({ error: 'Catalog app not found.' });
      return;
    }
    res.status(201).json({ teardown: promoted });
  });

  app.get('/api/admin/community', requireAdmin, (_req, res) => {
    res.json(radarStore.getAdminCommunity());
  });

  app.delete('/api/admin/comments/:id', requireAdmin, (req, res) => {
    const ok = radarStore.deleteCommentByAdmin(String(req.params.id || '').trim());
    if (!ok) {
      res.status(404).json({ error: 'Comment not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/arsenal', requireAdmin, (req, res) => {
    try {
      const tool = radarStore.addGithubToolByAdmin({
        repoFullName: String(req.body?.repoFullName || ''),
        description: String(req.body?.description || ''),
        primaryLanguage: String(req.body?.primaryLanguage || 'Swift'),
        categoryTag: req.body?.categoryTag,
        aiIndieUseCase: String(req.body?.aiIndieUseCase || ''),
        stars: Number(req.body?.stars || 1200),
      });
      res.status(201).json({ tool });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to add repository.',
      });
    }
  });

  app.delete('/api/admin/arsenal/:repo', requireAdmin, (req, res) => {
    const repo = decodeURIComponent(String(req.params.repo || ''));
    const ok = radarStore.deleteGithubToolByAdmin(repo);
    if (!ok) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/scanner', requireAdmin, (req, res) => {
    if (typeof req.body?.autoScanEnabled === 'boolean') {
      radarStore.updateScannerConfig({
        autoScanEnabled: req.body.autoScanEnabled,
      });
    }
    res.json(getLiveScannerStatus());
  });

  app.patch('/api/admin/cases/pipeline', requireAdmin, (req, res) => {
    if (typeof req.body?.autoBatchEnabled === 'boolean') {
      radarStore.updateCasePipelineConfig({
        autoBatchEnabled: req.body.autoBatchEnabled,
      });
    }
    res.json(getLiveCasePipelineStatus());
  });

  app.delete('/api/admin/cases/:id', requireAdmin, (req, res) => {
    const ok = radarStore.deleteCaseStudyByAdmin(String(req.params.id || '').trim());
    if (!ok) {
      res.status(404).json({ error: 'Case study not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    try {
      const settings = radarStore.updateSiteSettings({
        authWallEnabled: req.body?.authWallEnabled,
        featuredAppSlug: req.body?.featuredAppSlug,
        defaultCountry: req.body?.defaultCountry,
        announcementText: req.body?.announcementText,
        announcementHref: req.body?.announcementHref,
        seoTagline: req.body?.seoTagline,
        newPasscode: req.body?.newPasscode,
      });
      res.json({ settings });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    }
  });

  // 6. Opportunity Voter (authenticated, per-user deduplicated)
  app.post('/api/teardowns/:id/vote', (req, res) => {
    const user = radarStore.getUserByToken(extractBearerToken(req));
    if (!user) {
      res.status(401).json({ error: 'Please sign in to vote on opportunities.' });
      return;
    }

    const voteType = req.body?.voteType;
    if (!isVoteType(voteType)) {
      res.status(400).json({ error: 'Invalid vote type.' });
      return;
    }

    try {
      const result = radarStore.castVote(user.id, req.params.id, voteType);
      res.json({
        voteWorthBuilding: result.teardown.voteWorthBuilding,
        voteTooCrowded: result.teardown.voteTooCrowded,
        voteBuildingNow: result.teardown.voteBuildingNow,
        userVote: result.userVote,
      });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Teardown not found.',
      });
    }
  });

  // 7. Developer Discussion Comment (authenticated)
  app.post('/api/teardowns/:id/comments', (req, res) => {
    const user = radarStore.getUserByToken(extractBearerToken(req));
    if (!user) {
      res.status(401).json({ error: 'Please sign in to post a comment.' });
      return;
    }

    try {
      const comment = radarStore.addComment(
        user,
        req.params.id,
        String(req.body?.body || ''),
      );
      res.status(201).json({ comment });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not post comment.',
      });
    }
  });

  // 8. GitHub Indie Arsenal
  app.get('/api/arsenal', (_req, res) => {
    res.json(radarStore.getGithubTools());
  });

  app.post('/api/arsenal/sync', async (_req, res) => {
    try {
      const fresh = await syncLiveGithubArsenal();
      if (fresh.length > 0) {
        radarStore.upsertGithubTools(fresh);
      }
      res.json({
        syncedCount: fresh.length,
        ...radarStore.getGithubTools(),
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `GitHub sync failed: ${err.message}`
            : 'Unable to sync GitHub repositories.',
      });
    }
  });

  // 9. Auth routes (scrypt password hashing + Bearer token)
  app.post('/api/auth/register', (req, res) => {
    try {
      const result = radarStore.registerUser(
        String(req.body?.email || ''),
        String(req.body?.password || ''),
        String(req.body?.name || ''),
      );
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const result = radarStore.loginUser(
        String(req.body?.email || ''),
        String(req.body?.password || ''),
      );
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Login failed.',
      });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const user = radarStore.getUserByToken(extractBearerToken(req));
    res.json({ user });
  });

  app.post('/api/auth/logout', (req, res) => {
    radarStore.revokeSession(extractBearerToken(req));
    res.json({ ok: true });
  });

  // 10. Weekly Digest Subscription
  app.get('/api/newsletter/stats', (_req, res) => {
    res.json({ subscriberCount: radarStore.getNewsletterCount() });
  });

  app.post('/api/newsletter/subscribe', (req, res) => {
    const email = String(req.body?.email || '');
    const rawCountries = Array.isArray(req.body?.focusCountries)
      ? req.body.focusCountries
      : ['us', 'jp'];
    const focusCountries = rawCountries.filter((c: unknown): c is CountryCode =>
      typeof c === 'string' && isCountryCode(c),
    );
    const onlyLocalFirstApps = Boolean(req.body?.onlyLocalFirstApps);

    try {
      const subscription = radarStore.upsertNewsletter(
        email,
        focusCountries,
        onlyLocalFirstApps,
      );
      res.status(201).json({
        subscription,
        subscriberCount: radarStore.getNewsletterCount(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Subscription failed.',
      });
    }
  });

  // 11. Dynamic SEO Sitemap (all 1,000 iOS + Android teardowns)
  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = (process.env.APP_URL || DEFAULT_SITE_URL).replace(
      /\/+$/,
      '',
    );
    const { teardowns } = radarStore.listTeardowns({ page: 1, limit: 1500 });
    const today = new Date().toISOString().slice(0, 10);
    const escapeXml = (val: string) =>
      val
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const { cases } = radarStore.listCaseStudies({ page: 1, limit: 500 });
    const entries = [
      { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
      { loc: `${baseUrl}/insights`, priority: '0.95', changefreq: 'daily' },
      { loc: `${baseUrl}/teardowns`, priority: '0.9', changefreq: 'daily' },
      { loc: `${baseUrl}/cases`, priority: '0.9', changefreq: 'hourly' },
      { loc: `${baseUrl}/arsenal`, priority: '0.8', changefreq: 'weekly' },
      { loc: `${baseUrl}/digest`, priority: '0.8', changefreq: 'weekly' },
      ...cases.map((c) => ({
        loc: `${baseUrl}/cases/${encodeURIComponent(c.slug)}`,
        priority: '0.85',
        changefreq: 'weekly',
      })),
      ...teardowns.map((t) => ({
        loc: `${baseUrl}/teardown/${encodeURIComponent(t.slug)}`,
        priority: t.isEditorialPick ? '0.85' : '0.7',
        changefreq: 'weekly',
      })),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>`;
    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600')
      .send(xml);
  });

  // Mount Vite middleware in dev, or serve production dist/
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd && !fs.existsSync(path.join(distDir, 'index.html'))) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    const templateHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
    const siteOrigin = (process.env.APP_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
    app.get('/{*splat}', (req, res) => {
      const pathname = req.path || '/';
      if (pathname.startsWith('/market/')) {
        const country = pathname.slice('/market/'.length).replace(/\/+$/, '').toLowerCase();
        if (isCountryCode(country)) {
          res.type('text/html').send(buildMarketPageDocument(country, siteOrigin));
          return;
        }
      }
      if (pathname.startsWith('/teardown/')) {
        const slug = decodeURIComponent(pathname.slice('/teardown/'.length)).replace(
          /\/+$/,
          '',
        );
        const found = radarStore.getTeardownBySlug(slug);
        if (found) {
          const usPrice =
            found.crossRegionPrices.find((r) => r.country === 'us' && r.price > 0)
              ?.price ?? found.crossRegionPrices.find((r) => r.price > 0)?.price;
          const seo = buildTeardownSeo(found.app, found.teardown, usPrice, siteOrigin);
          const articleHtml = buildTeardownArticle(found.app, found.teardown, usPrice);
          res.type('text/html').send(injectSeoIntoHtml(templateHtml, seo, articleHtml));
          return;
        }
      } else if (pathname.startsWith('/cases/')) {
        const slug = decodeURIComponent(pathname.slice('/cases/'.length)).replace(/\/+$/, '');
        const foundCase = radarStore.getCaseStudyBySlug(slug);
        if (foundCase) {
          const seo = buildCaseStudySeo(foundCase.item, siteOrigin);
          const articleHtml = buildCaseArticle(foundCase.item);
          res.type('text/html').send(injectSeoIntoHtml(templateHtml, seo, articleHtml));
          return;
        }
      }
      const seo = buildStaticRouteSeo(pathname, siteOrigin);
      if (pathname === '/admin' || pathname.startsWith('/admin/')) {
        res.set('X-Robots-Tag', 'noindex, nofollow');
      }
      res.type('text/html').send(injectSeoIntoHtml(templateHtml, seo, buildStaticArticle(pathname)));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PaidAppHunt server listening on http://localhost:${PORT}`);
    startFourHourScheduler();
    startCaseStudyFourHourScheduler();
  });
}

startServer();
