/**
 * Pure browser HTML5 Canvas 2D PNG share card generator (zero external dependencies).
 *
 * All templates render at 2x HiDPI scale using a crisp dark slate palette,
 * system CJK + Latin fonts, graceful CORS monogram fallback for remote icons,
 * and the mandatory footer watermark: `paidapphunt.com | 全球付费 App 拆解`.
 */

import { getAppAppearances } from './analytics';
import { formatAppHeadlinePrice, formatLocalPrice } from './currency';
import type { AppMeta, GlobalSnapshot, MarketRecord, SyncRiser } from '../types';

export const SHARE_CARD_WATERMARK = 'paidapphunt.com | 全球付费 App 拆解';

const FONT_SANS =
  "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const FONT_MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

const ICON_FALLBACK_PALETTE = [
  '#2563eb',
  '#0891b2',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#059669',
  '#d97706',
  '#4f46e5',
  '#0d9488',
  '#dc2626',
];

const EMERGING_MARKETS = new Set([
  'in',
  'br',
  'tr',
  'id',
  'vn',
  'ph',
  'th',
  'mx',
  'cl',
  'co',
  'ar',
  'my',
  'za',
  'cn',
  'pl',
]);

const PALETTE = {
  bgTop: '#070b14',
  bgMid: '#0d1526',
  bgBot: '#060a12',
  card: 'rgba(15, 23, 42, 0.86)',
  cardSoft: 'rgba(30, 41, 59, 0.52)',
  border: 'rgba(148, 163, 184, 0.22)',
  borderStrong: 'rgba(148, 163, 184, 0.36)',
  fg: '#f8fafc',
  fgBody: '#e2e8f0',
  muted: '#94a3b8',
  subtle: '#64748b',
  amber: '#fbbf24',
  amberSoft: 'rgba(251, 191, 36, 0.16)',
  sky: '#38bdf8',
  skySoft: 'rgba(56, 189, 248, 0.16)',
  emerald: '#34d399',
  emeraldSoft: 'rgba(52, 211, 153, 0.16)',
  orange: '#fb923c',
  orangeSoft: 'rgba(251, 146, 60, 0.18)',
  rose: '#fb7185',
  roseSoft: 'rgba(251, 113, 133, 0.18)',
};

export interface RenderedShareCard {
  blob: Blob;
  width: number;
  height: number;
  filename: string;
}

export interface MonetizationCardOptions {
  aspect?: '16:9' | '4:5';
  summaryBullets?: string[];
}

export interface TcoComparisonParams {
  buyOncePrice: number;
  monthlySub: number;
  annualSub?: number;
  appName?: string;
}

export interface MoverCardItem extends SyncRiser {
  icon?: string;
  developer?: string;
  usd?: number;
  countryCount?: number;
}

export function downloadShareCard(card: RenderedShareCard): void {
  const url = URL.createObjectURL(card.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = card.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function slugifyFilePart(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'app'
  );
}

function colorFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return ICON_FALLBACK_PALETTE[h % ICON_FALLBACK_PALETTE.length];
}

function initialsFor(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && /[A-Za-z]/.test(parts[0][0] ?? '')) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'AP';
}

function createCanvas(logicalW: number, logicalH: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('PNG export failed'));
      else resolve(blob);
    }, 'image/png');
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1,
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, PALETTE.bgTop);
  bg.addColorStop(0.52, PALETTE.bgMid);
  bg.addColorStop(1, PALETTE.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient radials
  const g1 = ctx.createRadialGradient(w * 0.14, h * 0.12, 10, w * 0.14, h * 0.12, Math.max(w, h) * 0.52);
  g1.addColorStop(0, 'rgba(251, 191, 36, 0.11)');
  g1.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.88, h * 0.84, 10, w * 0.88, h * 0.84, Math.max(w, h) * 0.48);
  g2.addColorStop(0, 'rgba(56, 189, 248, 0.10)');
  g2.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Soft coordinate dot grid
  ctx.fillStyle = 'rgba(148, 163, 184, 0.065)';
  const step = 36;
  for (let y = 18; y < h; y += step) {
    for (let x = 18; x < w; x += step) {
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }
}

function drawBrandHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  padX: number,
  y: number,
  tagLabel: string,
  rightText?: string,
): void {
  // Brand glyph
  ctx.save();
  const cx = padX + 12;
  const cy = y + 13;
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.restore();

  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fg;
  ctx.fillText('PaidAppHunt', padX + 32, y + 3);

  const brandWidth = ctx.measureText('PaidAppHunt').width;

  // Tag pill
  ctx.font = `600 12px ${FONT_SANS}`;
  const pillTextW = ctx.measureText(tagLabel).width;
  const pillX = padX + 46 + brandWidth;
  const pillW = pillTextW + 20;
  fillRoundRect(ctx, pillX, y + 2, pillW, 23, 11.5, PALETTE.amberSoft, 'rgba(251, 191, 36, 0.35)');
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(tagLabel, pillX + 10, y + 7);

  if (rightText) {
    ctx.font = `500 12px ${FONT_MONO}`;
    const rw = ctx.measureText(rightText).width;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(rightText, w - padX - rw, y + 7);
  }
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  padX: number,
  rightMeta?: string,
): void {
  const fy = h - 56;
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, fy);
  ctx.lineTo(w - padX, fy);
  ctx.stroke();

  // Mandatory watermark
  ctx.beginPath();
  ctx.arc(padX + 5, fy + 26, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();

  ctx.font = `600 14px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fgBody;
  ctx.fillText(SHARE_CARD_WATERMARK, padX + 18, fy + 18);

  if (rightMeta) {
    ctx.font = `500 12px ${FONT_MONO}`;
    const rw = ctx.measureText(rightMeta).width;
    ctx.fillStyle = PALETTE.subtle;
    ctx.fillText(rightMeta, w - padX - rw, fy + 19);
  }
}

function loadCorsImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src || !/^https?:\/\//i.test(src) && !src.startsWith('/')) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 3500);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function drawAppTile(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  name: string,
  x: number,
  y: number,
  size: number,
): void {
  const r = size * 0.23;
  ctx.save();
  roundRectPath(ctx, x, y, size, size, r);
  ctx.clip();

  let drewImage = false;
  if (img) {
    try {
      ctx.drawImage(img, x, y, size, size);
      drewImage = true;
    } catch {
      drewImage = false;
    }
  }

  if (!drewImage) {
    const base = colorFor(name);
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, base);
    g.addColorStop(1, '#0f172a');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);

    const initials = initialsFor(name);
    ctx.font = `700 ${Math.round(size * 0.36)}px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, x + size / 2, y + size / 2 + 1);
  }
  ctx.restore();

  roundRectPath(ctx, x, y, size, size, r);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const lines: string[] = [];
  let line = '';

  const tokens = clean.match(/[\u3000-\u9fff\uff00-\uffef]|[A-Za-z0-9$%.,+:/#-]+|\s+|./g) ?? [clean];
  for (const tok of tokens) {
    if (!line && /^\s+$/.test(tok)) continue;
    const candidate = line + tok;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line.trim()) {
      lines.push(line.trim());
      if (lines.length === maxLines) {
        let last = lines[lines.length - 1];
        while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
          last = last.slice(0, -1);
        }
        lines[lines.length - 1] = `${last.trimEnd()}…`;
        return lines;
      }
      line = /^\s+$/.test(tok) ? '' : tok;
    } else {
      // Single oversized token fallback: split char-by-char
      let chunk = '';
      for (const ch of tok) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          if (lines.length === maxLines) {
            lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
            return lines;
          }
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    }
  }
  if (line.trim() && lines.length < maxLines) {
    lines.push(line.trim());
  }
  return lines;
}

function drawTextLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
): number {
  let cy = y;
  for (const line of lines) {
    ctx.fillText(line, x, cy);
    cy += lineHeight;
  }
  return cy;
}

function collectMarketPrices(
  app: AppMeta,
  snapshot: GlobalSnapshot,
): Array<{
  key: string;
  market: MarketRecord;
  rank: number | null;
  priceLabel: string;
  priceUsd: number;
  currency: string;
  chartKey: string;
}> {
  const results: Array<{
    key: string;
    market: MarketRecord;
    rank: number | null;
    priceLabel: string;
    priceUsd: number;
    currency: string;
    chartKey: string;
  }> = [];

  for (const [key, market] of Object.entries(snapshot.markets)) {
    const entries = Object.entries(market.charts);
    // Prefer paid:all -> any paid:* -> grossing:* -> any other
    const ranked = entries.sort(([a], [b]) => {
      const score = (k: string) =>
        k === 'paid:all' ? 0 : k.startsWith('paid:') ? 1 : k.startsWith('grossing:') ? 2 : 3;
      return score(a) - score(b);
    });

    let matched: { chartKey: string; rank: number; p: string; usd: number; cur: string } | null = null;
    for (const [ck, rows] of ranked) {
      const hit = rows.find((r) => r.id === app.id);
      if (hit) {
        matched = { chartKey: ck, rank: hit.r, p: hit.p, usd: hit.usd, cur: hit.cur };
        break;
      }
    }

    if (matched) {
      results.push({
        key,
        market,
        rank: matched.rank,
        priceLabel: formatLocalPrice(matched.p, matched.cur),
        priceUsd: matched.usd,
        currency: matched.cur,
        chartKey: matched.chartKey,
      });
    } else {
      results.push({
        key,
        market,
        rank: null,
        priceLabel: '—',
        priceUsd: 0,
        currency: market.cur,
        chartKey: '',
      });
    }
  }

  return results;
}

function defaultMonetizationBullets(
  app: AppMeta,
  paidStats: {
    countryCount: number;
    bestRank: number | null;
    minUsd: number;
    maxUsd: number;
    avgUsd: number;
  },
): string[] {
  const headlinePrice = formatAppHeadlinePrice(app);
  const bullets: string[] = [];

  if (paidStats.countryCount > 0 && paidStats.maxUsd > 0) {
    bullets.push(
      `全球价格带 $${paidStats.minUsd.toFixed(2)} – $${paidStats.maxUsd.toFixed(2)}（均价 $${paidStats.avgUsd.toFixed(2)}），美区/基准定价 ${headlinePrice}。`,
    );
  } else if (headlinePrice !== '—') {
    bullets.push(`基准定价 ${headlinePrice}，建议结合多国购买力差异设置本地化价格锚点。`);
  } else {
    bullets.push('当前暂未进入今日 Top 快照，暂无实时基准定价。');
  }

  if (paidStats.countryCount > 0) {
    bullets.push(
      `当前覆盖 ${paidStats.countryCount} 个国家/地区榜单${paidStats.bestRank ? `，最高冲至 #${paidStats.bestRank}` : ''}，具备跨市场复制信号。`,
    );
  } else {
    bullets.push(`当前暂未进入今日 Top 快照，可参考同品类付费买断与内购混合分层策略。`);
  }

  if (typeof app.rating === 'number' && app.rating > 0) {
    bullets.push(
      `商店评分 ${app.rating.toFixed(2)}★（累计 ${app.ratingCount.toLocaleString()} 条评价），最近更新 ${app.updatedDate ? app.updatedDate.slice(0, 10) : '近期'}。`,
    );
  } else {
    bullets.push(`开发商 ${app.developer || '独立团队'}，聚焦清晰单点价值并持续通过版本迭代维持榜单曝光。`);
  }

  return bullets;
}

/**
 * Template 1: App Monetization Anatomy Card (`16:9` or `4:5`)
 */
export async function renderAppMonetizationCard(
  app: AppMeta,
  snapshot: GlobalSnapshot,
  options: MonetizationCardOptions = {},
): Promise<RenderedShareCard> {
  const aspect = options.aspect ?? '16:9';
  const isWide = aspect === '16:9';
  const W = isWide ? 1200 : 960;
  const H = isWide ? 675 : 1200;
  const padX = isWide ? 54 : 52;

  const { canvas, ctx } = createCanvas(W, H);
  drawBackdrop(ctx, W, H);

  const iconImg = await loadCorsImage(app.icon);
  const appearances = getAppAppearances(snapshot, app.id);
  const byCountry = new Map<
    string,
    { rank: number; usd: number; label: string; code: string; zh: string; tier: number }
  >();
  for (const a of appearances) {
    const tier = a.chartKey === 'paid:all' ? 0 : a.chartKey.startsWith('paid:') ? 1 : a.chartKey.startsWith('grossing:') ? 2 : 3;
    const prev = byCountry.get(a.countryKey);
    if (!prev || tier < prev.tier || (tier === prev.tier && a.rank < prev.rank)) {
      byCountry.set(a.countryKey, {
        rank: a.rank,
        usd: a.priceUsd,
        label: a.priceLabel,
        code: a.countryCode,
        zh: a.countryZh,
        tier,
      });
    }
  }
  const uniqueMarkets = [...byCountry.values()].sort((a, b) => a.rank - b.rank);
  const pricedUsd = uniqueMarkets.map((m) => m.usd).filter((v) => v > 0);
  const paidStats = {
    countryCount: uniqueMarkets.length,
    bestRank: uniqueMarkets.length ? uniqueMarkets[0].rank : null,
    minUsd: pricedUsd.length ? Math.min(...pricedUsd) : app.usPrice || 0,
    maxUsd: pricedUsd.length ? Math.max(...pricedUsd) : app.usPrice || 0,
    avgUsd: pricedUsd.length
      ? pricedUsd.reduce((s, v) => s + v, 0) / pricedUsd.length
      : app.usPrice || 0,
  };

  const bullets = (options.summaryBullets?.filter((b) => b.trim().length > 0) ?? []).slice(0, 4);
  const finalBullets =
    bullets.length > 0 ? bullets : defaultMonetizationBullets(app, paidStats);

  const headlinePrice = formatAppHeadlinePrice(app);
  const ratingText =
    typeof app.rating === 'number' && app.rating > 0 ? `${app.rating.toFixed(2)}★` : '—';
  const reviewText =
    app.ratingCount > 0 ? `${app.ratingCount.toLocaleString()} 评价` : '暂无评价';

  drawBrandHeader(
    ctx,
    W,
    padX,
    isWide ? 36 : 42,
    '变现解剖单图',
    `${snapshot.fetchedDate || ''} · ${snapshot.countryCount} 国快照`,
  );

  if (isWide) {
    // 16:9 horizontal layout
    const leftW = 470;
    const rightX = padX + leftW + 30;
    const rightW = W - padX - rightX;
    const topY = 98;

    // App hero card
    fillRoundRect(ctx, padX, topY, leftW, 210, 22, PALETTE.card, PALETTE.border);
    drawAppTile(ctx, iconImg, app.name, padX + 26, topY + 26, 90);

    ctx.font = `700 28px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.fg;
    const nameLines = wrapLines(ctx, app.name, leftW - 156, 2);
    drawTextLines(ctx, nameLines, padX + 132, topY + 28, 34);

    ctx.font = `500 14px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(
      wrapLines(ctx, app.developer || 'App Store', leftW - 156, 1)[0] || '',
      padX + 132,
      topY + 100,
    );

    const genreTag = app.genreName || 'Paid App';
    ctx.font = `600 12px ${FONT_SANS}`;
    const gw = ctx.measureText(genreTag).width + 18;
    fillRoundRect(ctx, padX + 26, topY + 148, gw, 26, 8, PALETTE.skySoft, 'rgba(56,189,248,0.32)');
    ctx.fillStyle = PALETTE.sky;
    ctx.fillText(genreTag, padX + 35, topY + 155);

    const idLabel = `ID ${app.id}`;
    ctx.font = `500 12px ${FONT_MONO}`;
    const idw = ctx.measureText(idLabel).width + 18;
    fillRoundRect(ctx, padX + 36 + gw, topY + 148, idw, 26, 8, PALETTE.cardSoft, PALETTE.border);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(idLabel, padX + 45 + gw, topY + 155);

    // 2x2 KPI tiles
    const kpiTop = topY + 228;
    const tileW = (leftW - 16) / 2;
    const tileH = 122;
    const kpis = [
      {
        label: '美区 / 基准定价',
        value: headlinePrice,
        sub: paidStats.avgUsd > 0 ? `均价 $${paidStats.avgUsd.toFixed(2)}` : '暂无实时快照价',
        color: PALETTE.amber,
      },
      { label: '上榜国家 / 地区', value: `${paidStats.countryCount}`, sub: `共追踪 ${snapshot.countryCount} 国`, color: PALETTE.sky },
      {
        label: '最高榜单排名',
        value: paidStats.bestRank ? `#${paidStats.bestRank}` : '—',
        sub: uniqueMarkets[0] ? `${uniqueMarkets[0].code} · ${uniqueMarkets[0].zh}` : '未入当日 Top',
        color: PALETTE.emerald,
      },
      { label: '用户评分', value: ratingText, sub: reviewText, color: PALETTE.fg },
    ];
    kpis.forEach((k, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const kx = padX + col * (tileW + 16);
      const ky = kpiTop + row * (tileH + 16);
      fillRoundRect(ctx, kx, ky, tileW, tileH, 18, PALETTE.card, PALETTE.border);
      ctx.font = `500 12px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(k.label, kx + 20, ky + 18);
      ctx.font = `700 32px ${FONT_MONO}`;
      ctx.fillStyle = k.color;
      ctx.fillText(k.value, kx + 20, ky + 46);
      ctx.font = `500 12px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.subtle;
      ctx.fillText(k.sub, kx + 20, ky + 90);
    });

    // Right: Summary Bullets + Price Band Bar
    const panelH = 488;
    fillRoundRect(ctx, rightX, topY, rightW, panelH, 22, PALETTE.card, PALETTE.border);

    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.fg;
    ctx.fillText('核心变现拆解要点', rightX + 28, topY + 26);

    ctx.fillStyle = PALETTE.amber;
    fillRoundRect(ctx, rightX + 28, topY + 58, 42, 3, 1.5, PALETTE.amber);

    let by = topY + 80;
    finalBullets.forEach((b, i) => {
      const numStr = `0${i + 1}`;
      fillRoundRect(ctx, rightX + 28, by + 2, 30, 26, 8, PALETTE.amberSoft);
      ctx.font = `700 12px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText(numStr, rightX + 35, by + 9);

      ctx.font = `500 16px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.fgBody;
      const lines = wrapLines(ctx, b, rightW - 100, 3);
      by = drawTextLines(ctx, lines, rightX + 72, by + 2, 25) + 22;
    });

    // Global price spread bar at bottom of right panel
    const barY = topY + panelH - 104;
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rightX + 28, barY - 18);
    ctx.lineTo(rightX + rightW - 28, barY - 18);
    ctx.stroke();

    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('全球价格区间（折合 USD）', rightX + 28, barY);

    const trackX = rightX + 28;
    const trackW = rightW - 56;
    const trackY = barY + 28;
    fillRoundRect(ctx, trackX, trackY, trackW, 12, 6, 'rgba(148, 163, 184, 0.16)');
    const spreadGrad = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
    spreadGrad.addColorStop(0, PALETTE.emerald);
    spreadGrad.addColorStop(0.5, PALETTE.sky);
    spreadGrad.addColorStop(1, PALETTE.amber);
    fillRoundRect(ctx, trackX + 16, trackY, Math.max(40, trackW - 32), 12, 6, spreadGrad);

    if (paidStats.maxUsd > paidStats.minUsd) {
      const avgPct = Math.max(
        0.08,
        Math.min(0.92, (paidStats.avgUsd - paidStats.minUsd) / (paidStats.maxUsd - paidStats.minUsd)),
      );
      const mx = trackX + 16 + (trackW - 32) * avgPct;
      ctx.beginPath();
      ctx.arc(mx, trackY + 6, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = PALETTE.bgTop;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (paidStats.maxUsd > 0) {
      ctx.font = `600 13px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(`LOW $${paidStats.minUsd.toFixed(2)}`, trackX, trackY + 24);
      ctx.fillStyle = PALETTE.amber;
      const highTxt = `HIGH $${paidStats.maxUsd.toFixed(2)}`;
      ctx.fillText(highTxt, trackX + trackW - ctx.measureText(highTxt).width, trackY + 24);
      ctx.fillStyle = PALETTE.sky;
      const avgTxt = `AVG $${paidStats.avgUsd.toFixed(2)}`;
      ctx.fillText(avgTxt, trackX + (trackW - ctx.measureText(avgTxt).width) / 2, trackY + 24);
    } else {
      ctx.font = `500 12px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('暂无今日 Top 榜单跨国价格样本', trackX, trackY + 24);
    }
  } else {
    // 4:5 vertical poster layout
    const cw = W - padX * 2;
    fillRoundRect(ctx, padX, 108, cw, 232, 26, PALETTE.card, PALETTE.border);
    drawAppTile(ctx, iconImg, app.name, padX + 34, 146, 118);

    ctx.font = `700 36px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.fg;
    const nameLines = wrapLines(ctx, app.name, cw - 208, 2);
    const afterNameY = drawTextLines(ctx, nameLines, padX + 176, 148, 44);

    ctx.font = `500 17px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(
      wrapLines(ctx, app.developer || 'App Store', cw - 208, 1)[0] || '',
      padX + 176,
      Math.max(afterNameY + 6, 206),
    );

    const pillY = 286;
    const genreTag = app.genreName || 'Paid App';
    ctx.font = `600 13px ${FONT_SANS}`;
    const gw = ctx.measureText(genreTag).width + 20;
    fillRoundRect(ctx, padX + 34, pillY, gw, 28, 9, PALETTE.skySoft, 'rgba(56,189,248,0.34)');
    ctx.fillStyle = PALETTE.sky;
    ctx.fillText(genreTag, padX + 44, pillY + 7);

    const idLabel = `App ID: ${app.id}`;
    ctx.font = `500 13px ${FONT_MONO}`;
    const idw = ctx.measureText(idLabel).width + 20;
    fillRoundRect(ctx, padX + 46 + gw, pillY, idw, 28, 9, PALETTE.cardSoft, PALETTE.border);
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(idLabel, padX + 56 + gw, pillY + 7);

    // 2x2 KPI Grid
    const tileW = (cw - 20) / 2;
    const tileH = 136;
    const kpiY = 364;
    const kpis = [
      {
        label: '美区 / 基准定价',
        value: headlinePrice,
        sub: paidStats.avgUsd > 0 ? `全球均价 $${paidStats.avgUsd.toFixed(2)}` : '暂无实时快照价',
        color: PALETTE.amber,
      },
      { label: '上榜国家数', value: `${paidStats.countryCount}`, sub: `追踪 ${snapshot.countryCount} 个市场`, color: PALETTE.sky },
      {
        label: '最高排名',
        value: paidStats.bestRank ? `#${paidStats.bestRank}` : '—',
        sub: uniqueMarkets[0] ? `${uniqueMarkets[0].code} · ${uniqueMarkets[0].zh}` : '未入当日 Top',
        color: PALETTE.emerald,
      },
      { label: '商店评分', value: ratingText, sub: reviewText, color: PALETTE.fg },
    ];
    kpis.forEach((k, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const kx = padX + col * (tileW + 20);
      const ky = kpiY + row * (tileH + 20);
      fillRoundRect(ctx, kx, ky, tileW, tileH, 20, PALETTE.card, PALETTE.border);
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(k.label, kx + 24, ky + 20);
      ctx.font = `700 38px ${FONT_MONO}`;
      ctx.fillStyle = k.color;
      ctx.fillText(k.value, kx + 24, ky + 52);
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.subtle;
      ctx.fillText(k.sub, kx + 24, ky + 102);
    });

    // Bullets card
    const bTop = 682;
    const bH = 310;
    fillRoundRect(ctx, padX, bTop, cw, bH, 24, PALETTE.card, PALETTE.border);
    ctx.font = `700 19px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.fg;
    ctx.fillText('核心变现拆解要点', padX + 32, bTop + 26);

    let by = bTop + 72;
    finalBullets.slice(0, 3).forEach((b, i) => {
      fillRoundRect(ctx, padX + 32, by + 2, 32, 26, 8, PALETTE.amberSoft);
      ctx.font = `700 12px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText(`0${i + 1}`, padX + 40, by + 9);

      ctx.font = `500 17px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.fgBody;
      const lines = wrapLines(ctx, b, cw - 110, 2);
      by = drawTextLines(ctx, lines, padX + 80, by + 2, 26) + 22;
    });

    // Top markets strip
    const chipTop = 1018;
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('代表上榜市场与当地定价', padX, chipTop);

    const chips = uniqueMarkets.slice(0, 5);
    if (chips.length > 0) {
      const chipGap = 12;
      const chipW = (cw - chipGap * (chips.length - 1)) / chips.length;
      chips.forEach((c, idx) => {
        const cx = padX + idx * (chipW + chipGap);
        fillRoundRect(ctx, cx, chipTop + 28, chipW, 68, 14, PALETTE.cardSoft, PALETTE.border);
        ctx.font = `700 12px ${FONT_MONO}`;
        ctx.fillStyle = PALETTE.sky;
        ctx.fillText(`${c.code} · #${c.rank}`, cx + 14, chipTop + 42);
        ctx.font = `600 15px ${FONT_MONO}`;
        ctx.fillStyle = PALETTE.fg;
        ctx.fillText(c.label || `$${c.usd.toFixed(2)}`, cx + 14, chipTop + 66);
      });
    } else {
      ctx.font = `500 14px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.subtle;
      ctx.fillText(`全球价格带 $${paidStats.minUsd.toFixed(2)} – $${paidStats.maxUsd.toFixed(2)}（${snapshot.fetchedDate}）`, padX, chipTop + 36);
    }
  }

  drawFooter(ctx, W, H, padX, `App Store 公开榜单快照 · ${snapshot.fetchedDate}`);

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    filename: `paidapphunt-${slugifyFilePart(app.name)}-${aspect === '16:9' ? '16x9' : '4x5'}.png`,
  };
}

/**
 * Template 2: 40-Country Price Ladder Heatmap (`3:4`)
 */
export async function renderPriceHeatmapCard(
  app: AppMeta,
  snapshot: GlobalSnapshot,
): Promise<RenderedShareCard> {
  const W = 900;
  const H = 1200;
  const padX = 44;
  const cw = W - padX * 2;

  const { canvas, ctx } = createCanvas(W, H);
  drawBackdrop(ctx, W, H);

  const iconImg = await loadCorsImage(app.icon);
  const allMarkets = collectMarketPrices(app, snapshot);

  const usEntry = allMarkets.find((m) => m.key.toLowerCase() === 'us' || m.market.code.toUpperCase() === 'US');
  const usBaseline =
    usEntry && usEntry.priceUsd > 0
      ? usEntry.priceUsd
      : app.usPrice > 0
        ? app.usPrice
        : null;

  const priced = allMarkets.filter((m) => m.priceUsd > 0).sort((a, b) => b.priceUsd - a.priceUsd);
  const unpriced = allMarkets
    .filter((m) => m.priceUsd <= 0)
    .sort((a, b) => a.market.code.localeCompare(b.market.code));
  const ordered = [...priced, ...unpriced].slice(0, 40);

  const maxEntry = priced[0] ?? null;
  const minEntry = priced.length > 0 ? priced[priced.length - 1] : null;
  const maxUsd = maxEntry?.priceUsd ?? 1;
  const minUsd = minEntry?.priceUsd ?? 0;

  const isInverted = (entry: (typeof allMarkets)[number]): boolean => {
    if (!usBaseline || entry.priceUsd <= 0) return false;
    const code = entry.market.code.toLowerCase();
    return EMERGING_MARKETS.has(code) && entry.priceUsd > usBaseline * 1.02;
  };

  drawBrandHeader(
    ctx,
    W,
    padX,
    36,
    '40 国价格热力图',
    `${priced.length}/${allMarkets.length} 国入榜`,
  );

  // App header card
  fillRoundRect(ctx, padX, 88, cw, 118, 20, PALETTE.card, PALETTE.border);
  drawAppTile(ctx, iconImg, app.name, padX + 22, 111, 72);

  ctx.font = `700 26px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fg;
  ctx.fillText(wrapLines(ctx, app.name, cw - 290, 1)[0] || app.name, padX + 112, 114);

  ctx.font = `500 13px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(
    `${app.developer || 'App Store'} · 按折合 USD 降序排列`,
    padX + 112,
    152,
  );

  const spreadMultiple =
    minUsd > 0 && maxUsd > 0 ? `${(maxUsd / minUsd).toFixed(2)}×` : '—';

  // Summary strip inside header right
  const stats = [
    { label: '最高', val: maxEntry ? `$${maxEntry.priceUsd.toFixed(2)}` : '—', col: PALETTE.orange },
    { label: 'US 基准', val: usBaseline ? `$${usBaseline.toFixed(2)}` : '—', col: PALETTE.sky },
    { label: '最低', val: minEntry ? `$${minEntry.priceUsd.toFixed(2)}` : '—', col: PALETTE.emerald },
    { label: '价差', val: spreadMultiple, col: PALETTE.amber },
  ];
  const statsGap = 10;
  const statsW = (cw - statsGap * 3) / 4;
  stats.forEach((st, idx) => {
    const sx = padX + idx * (statsW + statsGap);
    fillRoundRect(ctx, sx, 222, statsW, 64, 14, PALETTE.card, PALETTE.border);
    ctx.font = `500 11px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(st.label, sx + 16, 234);
    ctx.font = `700 21px ${FONT_MONO}`;
    ctx.fillStyle = st.col;
    ctx.fillText(st.val, sx + 16, 254);
  });

  // 4 x 10 grid
  const cols = 4;
  const rows = 10;
  const gapX = 10;
  const gapY = 9;
  const gridTop = 304;
  const gridBottom = 1076;
  const cellW = (cw - gapX * (cols - 1)) / cols;
  const cellH = (gridBottom - gridTop - gapY * (rows - 1)) / rows;

  const span = Math.max(0.01, maxUsd - minUsd);

  ordered.forEach((entry, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cellW + gapX);
    const y = gridTop + row * (cellH + gapY);

    const isUS = entry.market.code.toUpperCase() === 'US';
    const isHigh = Boolean(maxEntry && entry.key === maxEntry.key && priced.length > 1);
    const isLow = Boolean(minEntry && entry.key === minEntry.key && priced.length > 1);
    const inverted = isInverted(entry);

    let bg = 'rgba(15, 23, 42, 0.70)';
    let border = 'rgba(148, 163, 184, 0.14)';
    let barColor = PALETTE.sky;
    let badge = '';
    let badgeColor = PALETTE.fg;

    if (entry.priceUsd > 0) {
      const norm = Math.max(0.08, Math.min(1, (entry.priceUsd - minUsd) / span));
      if (inverted) {
        bg = 'rgba(136, 19, 55, 0.34)';
        border = PALETTE.rose;
        barColor = PALETTE.rose;
        badge = '倒挂';
        badgeColor = PALETTE.rose;
      } else if (isHigh) {
        bg = 'rgba(124, 45, 18, 0.42)';
        border = PALETTE.orange;
        barColor = PALETTE.orange;
        badge = '最高';
        badgeColor = PALETTE.orange;
      } else if (isLow) {
        bg = 'rgba(6, 78, 59, 0.42)';
        border = PALETTE.emerald;
        barColor = PALETTE.emerald;
        badge = '最低';
        badgeColor = PALETTE.emerald;
      } else if (isUS) {
        bg = 'rgba(12, 74, 110, 0.46)';
        border = PALETTE.sky;
        barColor = PALETTE.sky;
        badge = 'US基准';
        badgeColor = PALETTE.sky;
      } else {
        const r = Math.round(15 + norm * 38);
        const g = Math.round(28 + (1 - norm) * 26);
        const b = Math.round(48 + norm * 10);
        bg = `rgba(${r}, ${g}, ${b}, 0.85)`;
        barColor = norm > 0.68 ? PALETTE.amber : norm < 0.32 ? PALETTE.emerald : PALETTE.sky;
      }
    }

    fillRoundRect(
      ctx,
      x,
      y,
      cellW,
      cellH,
      10,
      bg,
      border,
      isHigh || isLow || isUS || inverted ? 1.6 : 1,
    );

    // Top row: Country code + zh name + optional badge
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = entry.priceUsd > 0 ? PALETTE.fg : PALETTE.subtle;
    ctx.fillText(entry.market.code, x + 10, y + 8);

    ctx.font = `500 11px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(entry.market.zh.slice(0, 4), x + 32, y + 8);

    if (badge) {
      ctx.font = `700 9.5px ${FONT_SANS}`;
      const bw = ctx.measureText(badge).width;
      ctx.fillStyle = badgeColor;
      ctx.fillText(badge, x + cellW - bw - 8, y + 9);
    } else if (entry.rank) {
      ctx.font = `500 10px ${FONT_MONO}`;
      const rt = `#${entry.rank}`;
      const rw = ctx.measureText(rt).width;
      ctx.fillStyle = PALETTE.subtle;
      ctx.fillText(rt, x + cellW - rw - 8, y + 9);
    }

    if (entry.priceUsd > 0) {
      // Price row
      ctx.font = `700 14px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.fg;
      const localTxt = entry.priceLabel.length > 10 ? entry.priceLabel.slice(0, 10) : entry.priceLabel;
      ctx.fillText(localTxt, x + 10, y + 29);

      const usdTxt = `$${entry.priceUsd.toFixed(2)}`;
      ctx.font = `500 10.5px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(usdTxt, x + 10, y + 48);

      if (usBaseline && !isUS) {
        const pct = Math.round(((entry.priceUsd - usBaseline) / usBaseline) * 100);
        const pctTxt = `${pct >= 0 ? '+' : ''}${pct}%`;
        const pw = ctx.measureText(pctTxt).width;
        ctx.fillStyle = inverted || pct > 15 ? PALETTE.rose : pct < -10 ? PALETTE.emerald : PALETTE.muted;
        ctx.fillText(pctTxt, x + cellW - pw - 8, y + 48);
      }

      // Heat bar
      const norm = Math.max(0.08, Math.min(1, entry.priceUsd / Math.max(maxUsd, 0.01)));
      fillRoundRect(ctx, x + 10, y + cellH - 9, cellW - 20, 4, 2, 'rgba(148,163,184,0.14)');
      fillRoundRect(ctx, x + 10, y + cellH - 9, (cellW - 20) * norm, 4, 2, barColor);
    } else {
      ctx.font = `500 12px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.subtle;
      ctx.fillText('— 未入当日榜', x + 10, y + 34);
    }
  });

  // Legend row
  const legendY = 1100;
  const legendItems = [
    { label: '最高价', color: PALETTE.orange },
    { label: 'US 基准', color: PALETTE.sky },
    { label: '最低价', color: PALETTE.emerald },
    { label: '倒挂异常（新兴市场 > US）', color: PALETTE.rose },
  ];
  let lx = padX;
  legendItems.forEach((item) => {
    fillRoundRect(ctx, lx, legendY + 2, 11, 11, 3, item.color);
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(item.label, lx + 17, legendY);
    lx += ctx.measureText(item.label).width + 42;
  });

  drawFooter(ctx, W, H, padX, `USD 为近似汇率换算 · ${snapshot.fetchedDate}`);

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    filename: `paidapphunt-${slugifyFilePart(app.name)}-price-heatmap-3x4.png`,
  };
}

/**
 * Template 3: 3-Year Buy-Once vs Subscription TCO Comparison Card (`1:1`)
 */
export async function renderTcoComparisonCard(
  params: TcoComparisonParams,
): Promise<RenderedShareCard> {
  const buyOnce = Math.max(0, Number.isFinite(params.buyOncePrice) ? params.buyOncePrice : 9.99);
  const monthly = Math.max(0.01, Number.isFinite(params.monthlySub) ? params.monthlySub : 4.99);
  const annual =
    typeof params.annualSub === 'number' && Number.isFinite(params.annualSub) && params.annualSub > 0
      ? params.annualSub
      : null;
  const appName = params.appName?.trim() || 'Paid App';

  const W = 1000;
  const H = 1000;
  const padX = 56;
  const cw = W - padX * 2;

  const { canvas, ctx } = createCanvas(W, H);
  drawBackdrop(ctx, W, H);

  drawBrandHeader(ctx, W, padX, 40, '3 年 TCO 对比图', '买断 vs 订阅');

  // Title
  ctx.font = `700 32px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fg;
  ctx.fillText(
    wrapLines(ctx, `${appName} · 3 年累计持有成本`, cw, 1)[0] || '3 年累计持有成本',
    padX,
    98,
  );
  ctx.font = `500 15px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(
    `买断 $${buyOnce.toFixed(2)}  ·  月付 $${monthly.toFixed(2)}/月${annual ? `  ·  年付 $${annual.toFixed(2)}/年` : ''}`,
    padX,
    144,
  );

  // Totals over 36 months
  const totalBuy = buyOnce;
  const totalMonthly = monthly * 36;
  const totalAnnual = annual !== null ? annual * 3 : null;
  const savingsPct =
    totalMonthly > 0 ? Math.round(((totalMonthly - totalBuy) / totalMonthly) * 100) : 0;

  const kpiGap = 16;
  const kpiCount = totalAnnual !== null ? 3 : 2;
  const kpiW = (cw - kpiGap * (kpiCount - 1)) / kpiCount;
  const kpis = [
    {
      label: '买断制 3 年总成本',
      value: `$${totalBuy.toFixed(2)}`,
      sub: savingsPct > 0 ? `相比月付省 ${savingsPct}%` : '一次性付费',
      color: PALETTE.amber,
    },
    {
      label: '月订阅 3 年总成本',
      value: `$${totalMonthly.toFixed(2)}`,
      sub: `$${monthly.toFixed(2)} × 36 个月`,
      color: PALETTE.rose,
    },
    ...(totalAnnual !== null && annual !== null
      ? [
          {
            label: '年订阅 3 年总成本',
            value: `$${totalAnnual.toFixed(2)}`,
            sub: `$${annual.toFixed(2)} × 3 年`,
            color: PALETTE.sky,
          },
        ]
      : []),
  ];

  kpis.forEach((k, idx) => {
    const x = padX + idx * (kpiW + kpiGap);
    fillRoundRect(ctx, x, 192, kpiW, 114, 18, PALETTE.card, PALETTE.border);
    ctx.font = `500 13px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(k.label, x + 22, 212);
    ctx.font = `700 32px ${FONT_MONO}`;
    ctx.fillStyle = k.color;
    ctx.fillText(k.value, x + 22, 238);
    ctx.font = `500 12.5px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.subtle;
    ctx.fillText(k.sub, x + 22, 279);
  });

  // Chart card
  const chartCardY = 330;
  const chartCardH = 528;
  fillRoundRect(ctx, padX, chartCardY, cw, chartCardH, 22, PALETTE.card, PALETTE.border);

  const plotX = padX + 76;
  const plotY = chartCardY + 60;
  const plotW = cw - 122;
  const plotH = chartCardH - 134;

  const rawMax = Math.max(totalBuy, totalMonthly, totalAnnual ?? 0, 20);
  const niceStep =
    rawMax <= 40 ? 10 : rawMax <= 100 ? 20 : rawMax <= 250 ? 50 : rawMax <= 600 ? 100 : Math.ceil(rawMax / 5 / 50) * 50;
  const maxY = Math.ceil((rawMax * 1.12) / niceStep) * niceStep;

  const xAt = (month: number) => plotX + (month / 36) * plotW;
  const yAt = (cost: number) => plotY + plotH - (cost / maxY) * plotH;

  // Legend inside chart header
  let lgx = plotX;
  const legendEntries = [
    { label: '买断制', color: PALETTE.amber },
    { label: '月订阅累计', color: PALETTE.rose },
    ...(annual !== null ? [{ label: '年订阅阶梯', color: PALETTE.sky }] : []),
  ];
  legendEntries.forEach((lg) => {
    fillRoundRect(ctx, lgx, chartCardY + 24, 18, 4, 2, lg.color);
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.fgBody;
    ctx.fillText(lg.label, lgx + 26, chartCardY + 18);
    lgx += ctx.measureText(lg.label).width + 58;
  });

  // Y gridlines
  ctx.font = `500 12px ${FONT_MONO}`;
  for (let v = 0; v <= maxY; v += niceStep) {
    const gy = yAt(v);
    ctx.strokeStyle = v === 0 ? PALETTE.borderStrong : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = PALETTE.subtle;
    const lbl = `$${v}`;
    ctx.fillText(lbl, plotX - ctx.measureText(lbl).width - 12, gy - 7);
  }

  // X ticks
  [0, 6, 12, 18, 24, 30, 36].forEach((m) => {
    const gx = xAt(m);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotY + plotH);
    ctx.stroke();

    const lbl = m === 0 ? '0月' : m % 12 === 0 ? `${m / 12}年` : `${m}月`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(lbl, gx - ctx.measureText(lbl).width / 2, plotY + plotH + 12);
  });

  // Soft shaded area under monthly line above buy-once after crossover
  const crossoverMonth = buyOnce / monthly;
  if (crossoverMonth >= 0 && crossoverMonth < 36) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xAt(crossoverMonth), yAt(buyOnce));
    ctx.lineTo(xAt(36), yAt(totalMonthly));
    ctx.lineTo(xAt(36), yAt(buyOnce));
    ctx.closePath();
    const fillG = ctx.createLinearGradient(xAt(crossoverMonth), 0, xAt(36), 0);
    fillG.addColorStop(0, 'rgba(251, 113, 133, 0.04)');
    fillG.addColorStop(1, 'rgba(251, 113, 133, 0.22)');
    ctx.fillStyle = fillG;
    ctx.fill();
    ctx.restore();
  }

  // Annual step curve (billed upfront at month 0, 12, 24)
  if (annual !== null) {
    ctx.save();
    ctx.strokeStyle = PALETTE.sky;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(annual));
    ctx.lineTo(xAt(12), yAt(annual));
    ctx.lineTo(xAt(12), yAt(annual * 2));
    ctx.lineTo(xAt(24), yAt(annual * 2));
    ctx.lineTo(xAt(24), yAt(annual * 3));
    ctx.lineTo(xAt(36), yAt(annual * 3));
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(xAt(36), yAt(annual * 3), 5, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.sky;
    ctx.fill();
  }

  // Monthly line
  ctx.save();
  ctx.strokeStyle = PALETTE.rose;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(xAt(0), yAt(0));
  ctx.lineTo(xAt(36), yAt(totalMonthly));
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(xAt(36), yAt(totalMonthly), 5.5, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.rose;
  ctx.fill();

  // Buy-once flat line
  ctx.save();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(xAt(0), yAt(buyOnce));
  ctx.lineTo(xAt(36), yAt(buyOnce));
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(xAt(36), yAt(buyOnce), 5.5, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();

  // Crossover marker & callout
  if (crossoverMonth > 0 && crossoverMonth <= 36) {
    const cx = xAt(crossoverMonth);
    const cy = yAt(buyOnce);

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, plotY + plotH);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.amber;
    ctx.fill();
    ctx.strokeStyle = PALETTE.bgTop;
    ctx.lineWidth = 2;
    ctx.stroke();

    const crossLabel = `回本交叉点：第 ${crossoverMonth.toFixed(1)} 个月`;
    ctx.font = `700 13px ${FONT_SANS}`;
    const boxW = ctx.measureText(crossLabel).width + 26;
    let bx = cx - boxW / 2;
    bx = Math.max(plotX + 6, Math.min(plotX + plotW - boxW - 6, bx));
    const by = Math.max(plotY + 12, cy - 48);
    fillRoundRect(ctx, bx, by, boxW, 30, 8, '#0b1220', PALETTE.amber, 1.4);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(crossLabel, bx + 13, by + 8);
  }

  // Bottom insight ribbon
  const insightText =
    crossoverMonth <= 36
      ? `结论：使用超过 ${Math.ceil(crossoverMonth)} 个月后，买断制比月付更省钱；3 年累计节省 $${Math.max(0, totalMonthly - totalBuy).toFixed(2)}。`
      : `结论：按当前定价，3 年内月订阅累计成本（$${totalMonthly.toFixed(2)}）仍低于买断价（$${totalBuy.toFixed(2)}）。`;
  ctx.font = `600 14px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fgBody;
  ctx.fillText(insightText, padX + 26, chartCardY + chartCardH - 36);

  // Quick note below chart
  ctx.font = `500 12.5px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.subtle;
  ctx.fillText(
    '注：按默认假设未计入大版本升级收费、汇率波动与地区税收差异；订阅价格可在拆解页自定义试算。',
    padX,
    884,
  );

  drawFooter(ctx, W, H, padX, 'TCO 测算模型 · 36 个月');

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    filename: `paidapphunt-${slugifyFilePart(appName)}-tco-1x1.png`,
  };
}

/**
 * Template 4: Weekly Top 5 Paid Movers Card (`4:5`)
 */
export async function renderMoversCard(
  movers: MoverCardItem[],
  date: string,
): Promise<RenderedShareCard> {
  const W = 960;
  const H = 1200;
  const padX = 50;
  const cw = W - padX * 2;

  const { canvas, ctx } = createCanvas(W, H);
  drawBackdrop(ctx, W, H);

  const top = movers.slice(0, 5);
  const icons = await Promise.all(top.map((m) => loadCorsImage(m.icon)));

  drawBrandHeader(ctx, W, padX, 40, '周榜异动', date || 'Latest');

  ctx.font = `800 38px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.fg;
  ctx.fillText('本周付费榜异动 TOP 5', padX, 102);

  ctx.font = `500 16px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(
    `追踪 40 国 App Store 买断付费榜单名次跃升应用 · 快照日期 ${date || '—'}`,
    padX,
    154,
  );

  const maxDelta = Math.max(
    1,
    ...top.map((m) => (typeof m.delta === 'number' && m.delta > 0 ? m.delta : 1)),
  );

  const startY = 208;
  const rowH = 158;
  const rowGap = 16;

  if (top.length === 0) {
    fillRoundRect(ctx, padX, startY, cw, 260, 22, PALETTE.card, PALETTE.border);
    ctx.font = `600 20px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('今日暂无足够的历史对比基线，次日同步后自动生成 Top 5 异动榜。', padX + 42, startY + 114);
  } else {
    top.forEach((m, idx) => {
      const y = startY + idx * (rowH + rowGap);
      fillRoundRect(
        ctx,
        padX,
        y,
        cw,
        rowH,
        22,
        PALETTE.card,
        idx === 0 ? 'rgba(251, 191, 36, 0.45)' : PALETTE.border,
        idx === 0 ? 1.6 : 1,
      );

      // Index numeral
      ctx.font = `800 30px ${FONT_MONO}`;
      ctx.fillStyle = idx === 0 ? PALETTE.amber : PALETTE.subtle;
      ctx.fillText(`0${idx + 1}`, padX + 26, y + 58);

      // Icon
      drawAppTile(ctx, icons[idx], m.name, padX + 90, y + 36, 84);

      // Name & metadata
      ctx.font = `700 24px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.fg;
      ctx.fillText(wrapLines(ctx, m.name, cw - 390, 1)[0] || m.name, padX + 196, y + 38);

      const metaParts = [
        m.developer ? m.developer : null,
        `${m.countryCode.toUpperCase()} · #${m.rank}`,
        m.countryCount && m.countryCount > 1 ? `覆盖 ${m.countryCount} 国` : null,
      ].filter(Boolean);
      ctx.font = `500 14px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(metaParts.join('  ·  '), padX + 196, y + 76);

      // Climb progress bar
      const barW = cw - 390;
      const deltaNum = typeof m.delta === 'number' && m.delta > 0 ? m.delta : 0;
      const ratio = deltaNum > 0 ? Math.max(0.12, deltaNum / maxDelta) : 0.25;
      fillRoundRect(ctx, padX + 196, y + 112, barW, 6, 3, 'rgba(148, 163, 184, 0.16)');
      fillRoundRect(
        ctx,
        padX + 196,
        y + 112,
        barW * ratio,
        6,
        3,
        idx === 0 ? PALETTE.amber : PALETTE.emerald,
      );

      // Right delta + price pill
      const deltaLabel = deltaNum > 0 ? `↑ +${deltaNum}` : 'NEW';
      ctx.font = `800 22px ${FONT_MONO}`;
      const dw = ctx.measureText(deltaLabel).width + 26;
      const dx = padX + cw - dw - 26;
      fillRoundRect(
        ctx,
        dx,
        y + 34,
        dw,
        40,
        12,
        PALETTE.emeraldSoft,
        'rgba(52, 211, 153, 0.36)',
      );
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(deltaLabel, dx + 13, y + 43);

      const priceText = m.priceLabel || (m.usd ? `$${m.usd.toFixed(2)}` : '—');
      ctx.font = `700 18px ${FONT_MONO}`;
      const pw = ctx.measureText(priceText).width;
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText(priceText, padX + cw - pw - 26, y + 92);
    });
  }

  // Summary strip
  fillRoundRect(ctx, padX, 1078, cw, 44, 12, PALETTE.cardSoft, PALETTE.border);
  ctx.font = `500 13px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(
    '数据来源：Apple App Store 公开付费榜 RSS（非真实营收或下载量），每日 02:00 UTC 自动同步。',
    padX + 20,
    1093,
  );

  drawFooter(ctx, W, H, padX, `Weekly Movers · ${date}`);

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    filename: `paidapphunt-movers-${slugifyFilePart(date || 'weekly')}-4x5.png`,
  };
}
