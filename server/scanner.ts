import crypto from 'node:crypto';
import { ALLOWED_COUNTRIES } from '../src/lib/radar';
import {
  computeNextFourHourSlot,
  computeScanDeltaSignals,
  isScanDue,
  SCAN_INTERVAL_MS,
} from '../src/lib/scheduler';
import type {
  CountryCode,
  ScannerStatusResponse,
  ScanRunRecord,
  ScanTriggerSource,
} from '../src/types/radar';
import { fetchLiveAppleChart } from './appleCollector';
import { syncLiveGithubArsenal } from './githubCollector';
import { radarStore } from './store';

let activeScanPromise: Promise<ScanRunRecord> | null = null;
let schedulerTimeout: ReturnType<typeof setTimeout> | null = null;
let schedulerInterval: ReturnType<typeof setInterval> | null = null;

export function isMarketScanInProgress(): boolean {
  return activeScanPromise !== null;
}

export function getLiveScannerStatus(): ScannerStatusResponse {
  return radarStore.getScannerStatus(isMarketScanInProgress());
}

/**
 * Executes a full 6-market live intelligence sweep (US/JP/GB/DE/HK/TW Top Paid + GitHub Indie Arsenal),
 * computes actionable rank-mover & new-entry delta signals, updates RadarStore, and persists scan history.
 * Deduplicates concurrent callers so overlapping scans never race.
 */
export async function runFullMarketScan(
  trigger: ScanTriggerSource = 'scheduled',
): Promise<ScanRunRecord> {
  if (activeScanPromise) {
    return activeScanPromise;
  }

  activeScanPromise = (async () => {
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    const prevRankings = radarStore.getRankingsSnapshot();
    const marketsScanned: CountryCode[] = [];
    let appsRefreshed = 0;
    let githubReposSynced = 0;
    const errors: string[] = [];

    // Fetch all 6 high-ARPU storefronts in staggered pairs to stay cleanly under Apple RSS/iTunes burst limits
    for (let i = 0; i < ALLOWED_COUNTRIES.length; i += 2) {
      const batch = ALLOWED_COUNTRIES.slice(i, i + 2);
      const batchResults = await Promise.allSettled(
        batch.map(async (country) => {
          try {
            const res = await fetchLiveAppleChart(country, 'top_paid');
            return { country, ...res };
          } catch {
            // Single lightweight retry after brief backoff for transient Apple edge hiccups
            await new Promise((resolve) => setTimeout(resolve, 350));
            const retryRes = await fetchLiveAppleChart(country, 'top_paid');
            return { country, ...retryRes };
          }
        }),
      );

      for (const outcome of batchResults) {
        if (outcome.status === 'fulfilled') {
          const { country, apps, rankings } = outcome.value;
          if (rankings.length > 0) {
            radarStore.upsertSyncedChart(country, 'top_paid', apps, rankings);
            marketsScanned.push(country);
            appsRefreshed += rankings.length;
          }
        } else {
          errors.push(
            outcome.reason instanceof Error
              ? outcome.reason.message
              : 'Storefront fetch timeout',
          );
        }
      }

      if (i + 2 < ALLOWED_COUNTRIES.length) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
    }

    // Refresh GitHub Indie Arsenal star velocity (non-blocking if rate-limited)
    try {
      const ghTools = await syncLiveGithubArsenal();
      if (ghTools.length > 0) {
        radarStore.upsertGithubTools(ghTools);
        githubReposSynced = ghTools.length;
      }
    } catch {
      // GitHub API unauthenticated rate limit is acceptable; store retains cached stars
    }

    const completedMs = Date.now();
    const completedAt = new Date(completedMs).toISOString();
    const nextRankings = radarStore.getRankingsSnapshot();
    const currentApps = radarStore.getAppsSnapshot();

    const signals = computeScanDeltaSignals(
      prevRankings,
      nextRankings,
      currentApps,
      completedAt,
      14,
    );

    const newEntriesCount = signals.filter((s) => s.kind === 'new_entry').length;
    const rankMoversCount = signals.filter(
      (s) => s.kind === 'rank_surge' || s.kind === 'price_shift',
    ).length;

    const status: ScanRunRecord['status'] =
      marketsScanned.length === ALLOWED_COUNTRIES.length
        ? 'completed'
        : marketsScanned.length > 0
          ? 'partial'
          : 'failed';

    const summary =
      marketsScanned.length > 0
        ? `Scanned ${marketsScanned.length}/${ALLOWED_COUNTRIES.length} markets (${marketsScanned
            .map((c) => c.toUpperCase())
            .join('/')}) · ${appsRefreshed} paid rankings refreshed · ${newEntriesCount} new entries, ${rankMoversCount} movers.`
        : `Scan completed with fallback cache (${errors[0] || 'upstream storefronts unreachable'}).`;

    const run: ScanRunRecord = {
      id: `scan_${crypto.randomBytes(5).toString('hex')}`,
      trigger,
      status,
      startedAt,
      completedAt,
      durationMs: Math.max(1, completedMs - startedMs),
      marketsScanned,
      appsRefreshed,
      newEntriesCount,
      rankMoversCount,
      githubReposSynced,
      summary,
    };

    radarStore.recordScanRun(run, signals);
    return run;
  })();

  try {
    return await activeScanPromise;
  } finally {
    activeScanPromise = null;
  }
}

/**
 * Starts the true background 4-hour market intelligence scanner aligned to UTC 4-hour boundaries
 * (00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC), plus a non-blocking startup catch-up if data is stale (>4h).
 */
export function startFourHourScheduler(): void {
  if (schedulerTimeout || schedulerInterval) return;

  const scheduleNextCycle = () => {
    const nextIso = computeNextFourHourSlot(Date.now());
    const delayMs = Math.max(5_000, Date.parse(nextIso) - Date.now());
    schedulerTimeout = setTimeout(() => {
      const cfg = radarStore.getScannerConfig();
      if (cfg.autoScanEnabled) {
        runFullMarketScan('scheduled').catch((err) => {
          console.error('[4h-scanner] Scheduled sweep failed:', err);
        });
      }
      schedulerInterval = setInterval(() => {
        const latestCfg = radarStore.getScannerConfig();
        if (latestCfg.autoScanEnabled) {
          runFullMarketScan('scheduled').catch((err) => {
            console.error('[4h-scanner] Interval sweep failed:', err);
          });
        }
      }, SCAN_INTERVAL_MS);
    }, delayMs);
  };

  scheduleNextCycle();

  // Startup catch-up: if last scan is > 4 hours old and autoScan is enabled, kick off asynchronously after 3s
  const cfg = radarStore.getScannerConfig();
  if (cfg.autoScanEnabled && isScanDue(cfg.lastScanAt, Date.now())) {
    setTimeout(() => {
      if (radarStore.getScannerConfig().autoScanEnabled) {
        runFullMarketScan('startup').catch((err) => {
          console.error('[4h-scanner] Startup catch-up sweep failed:', err);
        });
      }
    }, 3_000);
  }
}
