import { buildChartKey } from './analytics';
import type { AppMeta, ChartChannel, ChartRow, GenreKey, GlobalSnapshot } from '../types';

const FX_TO_USD: Record<string, number> = {
  USD: 1, CAD: 0.72, MXN: 0.05, BRL: 0.17, CLP: 0.00105, COP: 0.00024,
  GBP: 1.26, EUR: 1.05, SEK: 0.091, NOK: 0.09, DKK: 0.141, CHF: 1.12, PLN: 0.245,
  AED: 0.272, SAR: 0.267, ILS: 0.275, ZAR: 0.055,
  CNY: 0.138, HKD: 0.128, TWD: 0.031, JPY: 0.0065, KRW: 0.0007, SGD: 0.74,
  INR: 0.0118, IDR: 0.000062, THB: 0.029, VND: 0.000039, MYR: 0.224, PHP: 0.017,
  AUD: 0.63, NZD: 0.57,
};

function upgradeIcon(url: string): string {
  return url.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, '/256x256bb.jpg');
}

function toUsd(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Number((amount * (FX_TO_USD[currency.toUpperCase()] ?? 1)).toFixed(2));
}

export async function refreshMarketLiveFromApple(
  snapshot: GlobalSnapshot,
  countryKey: string,
  channel: ChartChannel,
  genre: GenreKey,
): Promise<GlobalSnapshot | null> {
  const market = snapshot.markets[countryKey];
  if (!market) return null;

  const feedName =
    channel === 'grossing'
      ? 'topgrossingapplications'
      : channel === 'free'
        ? 'topfreeapplications'
        : 'toppaidapplications';
  const targetGenre = channel === 'free' ? null : genre === 'all' ? null : genre;
  const genrePart = targetGenre ? `/genre=${targetGenre}` : '';
  const limit = targetGenre ? 10 : 15;
  const rssUrl = `https://itunes.apple.com/${countryKey}/rss/${feedName}/limit=${limit}${genrePart}/json`;

  const rssRes = await fetch(rssUrl);
  if (!rssRes.ok) return null;
  const rssJson = await rssRes.json();
  const entries = rssJson?.feed?.entry;
  if (!Array.isArray(entries) || entries.length === 0) return null;

  const chartKey = buildChartKey(channel, genre);
  const prevRows = market.charts[chartKey] ?? [];
  const prevRankById = new Map(prevRows.map((r) => [r.id, r.r]));

  const nextRows: ChartRow[] = [];
  const nextApps: Record<string, AppMeta> = { ...snapshot.apps };
  const missingIds: string[] = [];

  entries.slice(0, limit).forEach((e: Record<string, unknown>, idx: number) => {
    const idObj = e.id as { attributes?: Record<string, string> } | undefined;
    const id = String(idObj?.attributes?.['im:id'] || '');
    if (!id) return;
    const nameObj = e['im:name'] as { label?: string } | undefined;
    const artistObj = e['im:artist'] as { label?: string } | undefined;
    const priceObj = e['im:price'] as { label?: string; attributes?: { amount?: string; currency?: string } } | undefined;
    const catObj = e.category as { attributes?: Record<string, string> } | undefined;
    const images = Array.isArray(e['im:image']) ? (e['im:image'] as Array<{ label?: string }>) : [];
    const iconRaw = images[images.length - 1]?.label || '';
    const amount = Number(priceObj?.attributes?.amount || 0);
    const currency = String(priceObj?.attributes?.currency || market.cur || 'USD');
    const prevRank = prevRankById.get(id);
    const delta: number | 'new' | null =
      prevRows.length > 0 ? (prevRank ? prevRank - (idx + 1) : 'new') : null;

    nextRows.push({
      r: idx + 1,
      id,
      p: String(priceObj?.label || '').trim(),
      usd: toUsd(amount, currency),
      cur: currency,
      d: delta,
    });

    if (!nextApps[id]) {
      missingIds.push(id);
      nextApps[id] = {
        id,
        name: String(nameObj?.label || id).trim(),
        developer: String(artistObj?.label || '').trim(),
        icon: upgradeIcon(iconRaw),
        screenshots: [],
        genreId: String(catObj?.attributes?.['im:id'] || targetGenre || ''),
        genreName: String(catObj?.attributes?.label || ''),
        rating: null,
        ratingCount: 0,
        ratingDelta: null,
        sizeMb: null,
        version: '',
        releaseDate: '',
        updatedDate: '',
        usPrice: toUsd(amount, currency),
        usFormattedPrice: String(priceObj?.label || ''),
        storeUrl: `https://apps.apple.com/${countryKey}/app/id${id}`,
        description: '',
        hasLookup: false,
      };
    }
  });

  if (missingIds.length > 0) {
    try {
      const lkRes = await fetch(
        `https://itunes.apple.com/lookup?id=${missingIds.join(',')}&country=${encodeURIComponent(countryKey)}`,
      );
      if (lkRes.ok) {
        const lkJson = await lkRes.json();
        for (const item of lkJson?.results || []) {
          const id = String(item?.trackId || '');
          if (!id || !nextApps[id]) continue;
          nextApps[id] = {
            ...nextApps[id],
            name: String(item.trackName || nextApps[id].name),
            developer: String(item.artistName || nextApps[id].developer),
            icon: upgradeIcon(String(item.artworkUrl512 || item.artworkUrl100 || nextApps[id].icon)),
            genreId: String(item.primaryGenreId || nextApps[id].genreId),
            genreName: String(item.primaryGenreName || nextApps[id].genreName),
            rating: typeof item.averageUserRating === 'number' ? Number(item.averageUserRating.toFixed(1)) : null,
            ratingCount: Number(item.userRatingCount || 0),
            sizeMb: item.fileSizeBytes ? Number((Number(item.fileSizeBytes) / 1048576).toFixed(1)) : null,
            version: String(item.version || ''),
            releaseDate: String(item.releaseDate || '').slice(0, 10),
            updatedDate: String(item.currentVersionReleaseDate || '').slice(0, 10),
            storeUrl: String(item.trackViewUrl || nextApps[id].storeUrl),
            hasLookup: true,
          };
        }
      }
    } catch {
      // Keep RSS metadata if lookup enrichment fails
    }
  }

  return {
    ...snapshot,
    uniqueAppCount: Object.keys(nextApps).length,
    apps: nextApps,
    markets: {
      ...snapshot.markets,
      [countryKey]: {
        ...market,
        charts: {
          ...market.charts,
          [chartKey]: nextRows,
        },
      },
    },
  };
}
