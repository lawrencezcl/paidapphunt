import { COUNTRY_META, slugifyAppName } from './radar';
import type {
  AppRecord,
  DailyRanking,
  ScanSignalItem,
} from '../types/radar';

export const SCAN_INTERVAL_HOURS = 4;
export const SCAN_INTERVAL_MS = SCAN_INTERVAL_HOURS * 60 * 60 * 1000;
export const SCAN_CRON_EXPRESSION = '0 */4 * * *';
export const FOUR_HOUR_UTC_SLOTS = [
  '00:00',
  '04:00',
  '08:00',
  '12:00',
  '16:00',
  '20:00',
];

/**
 * Computes the next strict 4-hour UTC slot boundary (00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC)
 * strictly after `fromMs`.
 */
export function computeNextFourHourSlot(fromMs: number = Date.now()): string {
  const safeMs = Number.isFinite(fromMs) ? fromMs : Date.now();
  const nextBucketMs = (Math.floor(safeMs / SCAN_INTERVAL_MS) + 1) * SCAN_INTERVAL_MS;
  return new Date(nextBucketMs).toISOString();
}

/**
 * Computes remaining milliseconds until `nextScanAtIso`, clamped at 0.
 */
export function computeRemainingMs(
  nextScanAtIso: string,
  nowMs: number = Date.now(),
): number {
  const target = Date.parse(nextScanAtIso);
  if (!Number.isFinite(target)) return 0;
  return Math.max(0, target - nowMs);
}

/**
 * Formats milliseconds into HH:MM:SS tabular countdown string.
 */
export function formatCountdown(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':');
}

/**
 * Returns true if the last scan timestamp is missing, invalid, or older than `intervalHours`.
 */
export function isScanDue(
  lastScanAtIso: string | null | undefined,
  nowMs: number = Date.now(),
  intervalHours: number = SCAN_INTERVAL_HOURS,
): boolean {
  if (!lastScanAtIso) return true;
  const parsed = Date.parse(lastScanAtIso);
  if (!Number.isFinite(parsed)) return true;
  const thresholdMs = Math.max(1, intervalHours) * 60 * 60 * 1000;
  return nowMs - parsed >= thresholdMs;
}

/**
 * Computes actionable market intelligence delta signals by comparing previous and newly scanned rankings.
 * Captures:
 *  - `new_entry`: App newly charted in Top Paid for a storefront
 *  - `rank_surge`: App climbed >= 2 spots since the prior scan
 *  - `price_shift`: App changed its upfront ticket price
 *  - `top_mover`: High-momentum top-ranked paid app fallback so the Command Station feed stays actionable
 */
export function computeScanDeltaSignals(
  prevRankings: DailyRanking[],
  nextRankings: DailyRanking[],
  apps: AppRecord[],
  detectedAtIso: string = new Date().toISOString(),
  limit: number = 14,
): ScanSignalItem[] {
  const appById = new Map<string, AppRecord>(apps.map((a) => [a.id, a]));
  const prevByKey = new Map<string, DailyRanking>();
  for (const r of prevRankings) {
    prevByKey.set(`${r.appId}:${r.country}:${r.chartType}`, r);
  }

  const signals: Array<{ priority: number; item: ScanSignalItem }> = [];
  const seenAppMarket = new Set<string>();

  for (const next of nextRankings) {
    if (next.chartType !== 'top_paid') continue;
    const app = appById.get(next.appId);
    if (!app) continue;

    const dedupeKey = `${app.id}:${next.country}`;
    if (seenAppMarket.has(dedupeKey)) continue;

    const prev = prevByKey.get(`${next.appId}:${next.country}:${next.chartType}`);
    const countryCode = COUNTRY_META[next.country]?.code ?? next.country.toUpperCase();
    const slug =
      app.teardownSlug || slugifyAppName(app.name, app.storeId, app.platform);

    if (!prev || next.rankDelta === 999) {
      seenAppMarket.add(dedupeKey);
      signals.push({
        priority: 1000 - next.rank,
        item: {
          id: `sig_${app.id}_${next.country}_new`,
          kind: 'new_entry',
          appId: app.id,
          appName: app.name,
          developer: app.developer,
          platform: app.platform,
          iconUrl: app.iconUrl,
          iconAccent: app.iconAccent,
          slug,
          country: next.country,
          primaryGenre: app.primaryGenre,
          rank: next.rank,
          rankDelta: 999,
          formattedPrice: next.formattedPrice,
          soloBuildDifficulty: app.soloBuildDifficulty,
          headline: `Entered ${countryCode} Top Paid #${next.rank} at ${next.formattedPrice}`,
          detectedAt: detectedAtIso,
        },
      });
      continue;
    }

    const delta = prev.rank - next.rank;
    if (delta >= 2 || next.rankDelta >= 2) {
      const effectiveDelta = delta >= 2 ? delta : next.rankDelta;
      seenAppMarket.add(dedupeKey);
      signals.push({
        priority: 750 + effectiveDelta * 10 - next.rank,
        item: {
          id: `sig_${app.id}_${next.country}_surge`,
          kind: 'rank_surge',
          appId: app.id,
          appName: app.name,
          developer: app.developer,
          platform: app.platform,
          iconUrl: app.iconUrl,
          iconAccent: app.iconAccent,
          slug,
          country: next.country,
          primaryGenre: app.primaryGenre,
          rank: next.rank,
          rankDelta: effectiveDelta,
          formattedPrice: next.formattedPrice,
          soloBuildDifficulty: app.soloBuildDifficulty,
          headline: `Surged +${effectiveDelta} to #${next.rank} in ${countryCode} (${next.formattedPrice})`,
          detectedAt: detectedAtIso,
        },
      });
      continue;
    }

    if (prev.price > 0 && next.price > 0 && Math.abs(prev.price - next.price) >= 0.5) {
      seenAppMarket.add(dedupeKey);
      const direction = next.price > prev.price ? 'raised' : 'cut';
      signals.push({
        priority: 650 - next.rank,
        item: {
          id: `sig_${app.id}_${next.country}_price`,
          kind: 'price_shift',
          appId: app.id,
          appName: app.name,
          developer: app.developer,
          platform: app.platform,
          iconUrl: app.iconUrl,
          iconAccent: app.iconAccent,
          slug,
          country: next.country,
          primaryGenre: app.primaryGenre,
          rank: next.rank,
          rankDelta: delta,
          formattedPrice: next.formattedPrice,
          soloBuildDifficulty: app.soloBuildDifficulty,
          headline: `Price ${direction} from ${prev.formattedPrice} → ${next.formattedPrice} in ${countryCode}`,
          detectedAt: detectedAtIso,
        },
      });
    }
  }

  // If fewer than `limit` delta events occurred (e.g., stable chart hour), supplement with highest-momentum solo-friendly risers
  if (signals.length < limit) {
    const candidates = nextRankings
      .filter((r) => r.chartType === 'top_paid' && r.rank <= 25)
      .sort(
        (a, b) =>
          (b.rankDelta === 999 ? 50 : b.rankDelta) -
            (a.rankDelta === 999 ? 50 : a.rankDelta) || a.rank - b.rank,
      );

    for (const r of candidates) {
      if (signals.length >= limit) break;
      const app = appById.get(r.appId);
      if (!app) continue;
      const dedupeKey = `${app.id}:${r.country}`;
      if (seenAppMarket.has(dedupeKey)) continue;
      seenAppMarket.add(dedupeKey);

      const countryCode = COUNTRY_META[r.country]?.code ?? r.country.toUpperCase();
      const slug =
        app.teardownSlug || slugifyAppName(app.name, app.storeId, app.platform);
      const deltaLabel =
        r.rankDelta === 999
          ? 'NEW'
          : r.rankDelta > 0
            ? `+${r.rankDelta}`
            : 'Holding';

      signals.push({
        priority: 300 - r.rank + (app.soloBuildDifficulty <= 4 ? 40 : 0),
        item: {
          id: `sig_${app.id}_${r.country}_top`,
          kind: r.rankDelta >= 2 && r.rankDelta !== 999 ? 'rank_surge' : 'top_mover',
          appId: app.id,
          appName: app.name,
          developer: app.developer,
          platform: app.platform,
          iconUrl: app.iconUrl,
          iconAccent: app.iconAccent,
          slug,
          country: r.country,
          primaryGenre: app.primaryGenre,
          rank: r.rank,
          rankDelta: r.rankDelta,
          formattedPrice: r.formattedPrice,
          soloBuildDifficulty: app.soloBuildDifficulty,
          headline: `${countryCode} #${r.rank} (${deltaLabel}) · ${r.formattedPrice} · Diff ${app.soloBuildDifficulty}/10`,
          detectedAt: detectedAtIso,
        },
      });
    }
  }

  return signals
    .sort((a, b) => b.priority - a.priority)
    .slice(0, limit)
    .map((entry) => entry.item);
}
