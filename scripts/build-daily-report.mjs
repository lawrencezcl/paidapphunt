#!/usr/bin/env node
/**
 * PaidAppHunt — Daily Global Ranking Report generator.
 *
 * Reads the daily rankings dataset (public/data/rankings/*.json written by
 * scripts/build-rankings.mjs) and emits a Simplified-Chinese daily report:
 *   content/daily/<dataDate>.md
 *
 * The report covers all 40 storefronts: overall Top Paid 500 movements,
 * official-head risers / new entries / fallers, 14 category charts, price
 * structure, regional comparison and next-session watchlists. It is rendered
 * to static pages by scripts/build-static.mjs (/daily/ and /daily/<date>/).
 *
 * Idempotent: skips when content/daily/<dataDate>.md already exists, unless
 * --force is passed (so manual edits are never overwritten by a rebuild).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'public/data');
const RANK_DIR = path.join(DATA_DIR, 'rankings');
const OUT_DIR = path.join(ROOT, 'content/daily');
const FORCE = process.argv.includes('--force') || process.env.DAILY_FORCE === '1';

const snap = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'global-charts.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(RANK_DIR, 'index.json'), 'utf8'));
let prevSnapshot = null;
try {
  prevSnapshot = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'prev-charts.json'), 'utf8'));
} catch {
  prevSnapshot = null;
}

const dataDate = manifest.dataDate;
const prevDate = prevSnapshot?.fetchedDate || prevSnapshot?.date || '上一交易日';
const apps = snap.apps || {};
const GENRES = manifest.genres || [];

const outFile = path.join(OUT_DIR, `${dataDate}.md`);
if (fs.existsSync(outFile) && !FORCE) {
  console.log(`daily-report: ${dataDate} already exists — skip (pass --force to regenerate)`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fmtNum = (n) => Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
const fmtUsd = (n) => `$${(Math.round((Number(n) || 0) * 100) / 100).toFixed(2)}`;
const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
const middle = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
const deltaLabel = (d) =>
  d === 'new' ? 'NEW' : typeof d === 'number' ? (d > 0 ? `+${d}` : d < 0 ? `${d}` : '0') : '—';
const deltaZh = (d) =>
  d === 'new' ? '新上榜' : typeof d === 'number' && d > 0 ? `上升 ${d} 位` : typeof d === 'number' && d < 0 ? `下降 ${-d} 位` : '持平';
const link = (text, href) => `[${cell(text)}](${href})`;

function appMeta(id) {
  const a = apps[String(id)];
  if (!a) return { name: `App ${id}`, dev: '—', genreId: '', genreName: '', usd: 0 };
  return {
    name: a.name || `App ${id}`,
    dev: a.developer || '—',
    genreId: String(a.genreId || ''),
    genreName: a.genreName || '',
    usd: Number(a.usPrice) || 0,
  };
}

const regionZh = { na: '北美', latam: '拉丁美洲', eu: '欧洲', mea: '中东与非洲', apac: '亚太' };
const regionOrder = ['na', 'latam', 'eu', 'mea', 'apac'];

// ---------------------------------------------------------------------------
// Per-market analysis
// ---------------------------------------------------------------------------

const marketReports = [];

for (const info of manifest.marketList) {
  const rk = JSON.parse(fs.readFileSync(path.join(RANK_DIR, `${info.code}.json`), 'utf8'));
  const rawRows = rk.charts['paid:all']?.rows || [];
  const rows = rawRows.map((r) => {
    const meta = appMeta(r[1]);
    return { r: r[0], id: String(r[1]), p: r[2], usd: Number(r[3]) || 0, d: r[4], e: r[5] ? 1 : 0, meta };
  });
  const top10 = rows.slice(0, 10);
  const top10avg = mean(top10.map((x) => x.usd).filter((x) => x > 0));
  const allAvg = mean(rows.map((x) => x.usd).filter((x) => x > 0));

  const stat = {
    newOff: rows.filter((x) => x.d === 'new' && x.e === 0).length,
    newEst: rows.filter((x) => x.d === 'new' && x.e === 1).length,
    upOff: rows.filter((x) => x.e === 0 && typeof x.d === 'number' && x.d > 0).length,
    upEst: rows.filter((x) => x.e === 1 && typeof x.d === 'number' && x.d > 0).length,
    downOff: rows.filter((x) => x.e === 0 && typeof x.d === 'number' && x.d < 0).length,
    downEst: rows.filter((x) => x.e === 1 && typeof x.d === 'number' && x.d < 0).length,
  };

  const officialRisers = rows
    .filter((x) => x.e === 0 && typeof x.d === 'number' && x.d > 0)
    .sort((a, b) => b.d - a.d || a.r - b.r);
  const estRisers = rows
    .filter((x) => x.e === 1 && typeof x.d === 'number' && x.d > 0)
    .sort((a, b) => b.d - a.d || a.r - b.r);
  const officialNew = rows.filter((x) => x.e === 0 && x.d === 'new').sort((a, b) => a.r - b.r);
  const estNew = rows.filter((x) => x.e === 1 && x.d === 'new').sort((a, b) => a.r - b.r);
  const officialFallers = rows
    .filter((x) => x.e === 0 && typeof x.d === 'number' && x.d < 0)
    .sort((a, b) => a.d - b.d || a.r - b.r);

  const genreCharts = {};
  for (const g of GENRES) {
    const chart = rk.charts[`paid:${g.id}`];
    if (!chart || !Array.isArray(chart.rows)) continue;
    const grows = chart.rows.map((r) => {
      const meta = appMeta(r[1]);
      return { r: r[0], id: String(r[1]), p: r[2], usd: Number(r[3]) || 0, d: r[4], e: r[5] ? 1 : 0, meta };
    });
    const offRisers = grows
      .filter((x) => x.e === 0 && typeof x.d === 'number' && x.d > 0)
      .sort((a, b) => b.d - a.d || a.r - b.r);
    genreCharts[g.id] = {
      rows: grows,
      officialRows: grows.filter((x) => x.e === 0),
      upOff: grows.filter((x) => x.e === 0 && typeof x.d === 'number' && x.d > 0).length,
      upEst: grows.filter((x) => x.e === 1 && typeof x.d === 'number' && x.d > 0).length,
      downOff: grows.filter((x) => x.e === 0 && typeof x.d === 'number' && x.d < 0).length,
      newOff: grows.filter((x) => x.e === 0 && x.d === 'new').length,
      newEst: grows.filter((x) => x.e === 1 && x.d === 'new').length,
      total: grows.length,
      risers: offRisers,
      top1: grows.find((x) => x.r === 1) || null,
    };
  }

  marketReports.push({
    code: info.code,
    zh: info.zh,
    en: info.en,
    cur: info.cur,
    region: snap.markets?.[info.code]?.region || 'apac',
    rows,
    top10,
    top10avg,
    allAvg,
    stat,
    officialRisers,
    estRisers,
    officialNew,
    estNew,
    officialFallers,
    genreCharts,
    depth: rows.length,
    bounded: Boolean(info.charts?.['paid:all']?.bounded),
  });
}

const marketByCode = new Map(marketReports.map((m) => [m.code, m]));

// ---------------------------------------------------------------------------
// Cross-market aggregation (apps)
// ---------------------------------------------------------------------------

const agg = new Map();
for (const mk of marketReports) {
  for (const row of mk.rows) {
    let a = agg.get(row.id);
    if (!a) {
      a = {
        id: row.id,
        meta: row.meta,
        markets: [],
        offRises: [],
        estRises: [],
        offNews: [],
        estNews: [],
        offFalls: [],
        offSum: 0,
        bestD: 0,
        bestDMarket: '',
        bestRank: 9999,
        bestRankMarket: '',
        top1: [],
      };
      agg.set(row.id, a);
    }
    a.markets.push(mk.code);
    if (row.r < a.bestRank) {
      a.bestRank = row.r;
      a.bestRankMarket = mk.code;
    }
    if (row.r === 1) a.top1.push(mk.code);
    if (row.d === 'new') {
      if (row.e === 0) a.offNews.push(mk.code);
      else a.estNews.push(mk.code);
    } else if (typeof row.d === 'number' && row.d > 0) {
      if (row.e === 0) {
        a.offRises.push(mk.code);
        a.offSum += row.d;
        if (row.d > a.bestD) {
          a.bestD = row.d;
          a.bestDMarket = mk.code;
        }
      } else {
        a.estRises.push(mk.code);
      }
    } else if (typeof row.d === 'number' && row.d < 0 && row.e === 0) {
      a.offFalls.push(mk.code);
    }
  }
}
const aggList = [...agg.values()];

const momentum = aggList
  .filter((a) => a.offRises.length >= 2)
  .sort((a, b) => b.offRises.length - a.offRises.length || b.offSum - a.offSum || a.bestRank - b.bestRank);

const momentumWatch = aggList
  .filter((a) => a.offRises.length < 2 && (a.offRises.length + a.estRises.length >= 5 || a.offRises.length + a.estNews.length >= 5))
  .sort((a, b) => b.estRises.length + b.offRises.length - (a.estRises.length + a.offRises.length) || a.bestRank - b.bestRank)
  .slice(0, 8);

const newAcross = aggList
  .filter((a) => a.offNews.length >= 2)
  .sort((a, b) => b.offNews.length - a.offNews.length || a.bestRank - b.bestRank);

const newAcrossEst = aggList
  .filter((a) => a.offNews.length < 2 && a.offNews.length + a.estNews.length >= 4)
  .sort((a, b) => b.estNews.length - a.estNews.length || a.bestRank - b.bestRank)
  .slice(0, 8);

const fallingAcross = aggList
  .filter((a) => a.offFalls.length >= 2)
  .sort((a, b) => b.offFalls.length - a.offFalls.length || a.bestRank - b.bestRank)
  .slice(0, 12);

const chartKings = aggList
  .filter((a) => a.top1.length >= 1)
  .sort((a, b) => b.top1.length - a.top1.length || a.bestRank - b.bestRank);

// ---------------------------------------------------------------------------
// Category / region / price aggregates
// ---------------------------------------------------------------------------

const catAgg = new Map(
  GENRES.map((g) => [
    g.id,
    {
      g,
      upOff: 0,
      upEst: 0,
      newOff: 0,
      newEst: 0,
      downOff: 0,
      movers: [],
      newRows: [],
      top1Count: new Map(),
      markets: 0,
      officialRows: 0,
    },
  ]),
);
for (const mk of marketReports) {
  for (const g of GENRES) {
    const gc = mk.genreCharts[g.id];
    if (!gc) continue;
    const st = catAgg.get(g.id);
    st.markets += 1;
    st.officialRows += gc.officialRows.length;
    st.upOff += gc.upOff;
    st.upEst += gc.upEst;
    st.newOff += gc.newOff;
    st.newEst += gc.newEst;
    st.downOff += gc.downOff;
    for (const row of gc.risers) {
      st.movers.push({ name: row.meta.name, dev: row.meta.dev, cc: mk.code, zh: mk.zh, d: row.d, r: row.r, usd: row.usd });
    }
    for (const row of gc.rows) {
      if (row.d === 'new' && row.e === 0) st.newRows.push({ name: row.meta.name, cc: mk.code, zh: mk.zh, r: row.r, usd: row.usd });
    }
    if (gc.top1) {
      const nm = gc.top1.meta.name;
      st.top1Count.set(nm, (st.top1Count.get(nm) || 0) + 1);
    }
  }
}
const catStats = [...catAgg.values()]
  .filter((s) => s.markets > 0)
  .map((s) => {
    s.movers.sort((a, b) => b.d - a.d || a.r - b.r);
    s.newRows.sort((a, b) => a.r - b.r);
    const top1Sorted = [...s.top1Count.entries()].sort((a, b) => b[1] - a[1]);
    s.upRate = s.officialRows ? s.upOff / s.officialRows : 0;
    return { ...s, top1Top: top1Sorted.slice(0, 3) };
  })
  .sort((a, b) => b.upRate - a.upRate || b.upOff - a.upOff);

const regionAgg = new Map(regionOrder.map((r) => [r, { code: r, name: regionZh[r], markets: [], top10avg: [], newOff: 0, upOff: 0, downOff: 0, bestMover: null }]));
for (const mk of marketReports) {
  const rg = regionAgg.get(mk.region) || regionAgg.get('apac');
  rg.markets.push(mk.code);
  rg.top10avg.push(mk.top10avg);
  rg.newOff += mk.stat.newOff;
  rg.upOff += mk.stat.upOff;
  rg.downOff += mk.stat.downOff;
  const mv = mk.officialRisers[0];
  if (mv && (!rg.bestMover || mv.d > rg.bestMover.d)) {
    rg.bestMover = { name: mv.meta.name, zh: mk.zh, d: mv.d, r: mv.r };
  }
}
const regionStats = regionOrder.map((r) => {
  const rg = regionAgg.get(r);
  return { ...rg, avg: mean(rg.top10avg.filter((x) => x > 0)) };
});

const priceBuckets = [
  { label: '$0.99 及以下', min: 0, max: 0.99 },
  { label: '$1.00–1.99', min: 1, max: 1.99 },
  { label: '$2.00–2.99', min: 2, max: 2.99 },
  { label: '$3.00–3.99', min: 3, max: 3.99 },
  { label: '$4.00–4.99', min: 4, max: 4.99 },
  { label: '$5.00–9.99', min: 5, max: 9.99 },
  { label: '$10.00 及以上', min: 10, max: 999 },
];
const bucketCounts = priceBuckets.map((b) => ({ ...b, n: 0 }));
let top10Total = 0;
for (const mk of marketReports) {
  for (const row of mk.top10) {
    if (!(row.usd > 0)) continue;
    top10Total += 1;
    const b = bucketCounts.find((x) => row.usd >= x.min && row.usd <= x.max) || bucketCounts[bucketCounts.length - 1];
    b.n += 1;
  }
}
const usdTop10s = marketReports.map((m) => ({ zh: m.zh, code: m.code, avg: m.top10avg })).filter((m) => m.avg > 0);
const priciest = [...usdTop10s].sort((a, b) => b.avg - a.avg).slice(0, 5);
const cheapest = [...usdTop10s].sort((a, b) => a.avg - b.avg).slice(0, 5);
const globalTop10Avg = mean(usdTop10s.map((x) => x.avg));
const globalAllAvg = mean(marketReports.map((x) => x.allAvg).filter((x) => x > 0));

const totals = {
  markets: marketReports.length,
  overallOfficial: marketReports.reduce((s, m) => s + m.rows.filter((r) => r.e === 0).length, 0),
  overallEst: marketReports.reduce((s, m) => s + m.rows.filter((r) => r.e === 1).length, 0),
  rows: marketReports.reduce((s, m) => s + m.rows.length, 0),
  newOff: marketReports.reduce((s, m) => s + m.stat.newOff, 0),
  newEst: marketReports.reduce((s, m) => s + m.stat.newEst, 0),
  upOff: marketReports.reduce((s, m) => s + m.stat.upOff, 0),
  upEst: marketReports.reduce((s, m) => s + m.stat.upEst, 0),
  downOff: marketReports.reduce((s, m) => s + m.stat.downOff, 0),
  downEst: marketReports.reduce((s, m) => s + m.stat.downEst, 0),
};

const topMomentum = momentum[0] || null;
const topRiserSingle = marketReports
  .flatMap((m) => m.officialRisers.slice(0, 1).map((r) => ({ mk: m, r })))
  .sort((a, b) => b.r.d - a.r.d)[0];
const topCatMover = catStats
  .flatMap((s) => s.movers.slice(0, 1).map((m) => ({ s, m })))
  .sort((a, b) => b.m.d - a.m.d)[0];

// ---------------------------------------------------------------------------
// Markdown composition
// ---------------------------------------------------------------------------

const headlineBits = [];
if (topMomentum) headlineBits.push(`${topMomentum.meta.name} 跨 ${topMomentum.offRises.length} 市场同步上行`);
if (topRiserSingle) headlineBits.push(`${topRiserSingle.mk.zh}单日最大升幅 +${topRiserSingle.r.d} 位`);
const headlineExtra = headlineBits.join('，');
const title = `${dataDate} 全球付费 App 榜单日报：${headlineExtra || '40 国 Top 500 排名异动全览'}`;
const summary = `覆盖 ${totals.markets} 个国家/地区、${fmtNum(totals.rows)} 条 Top 500 付费榜位次：官方头 ${fmtNum(totals.upOff + totals.newOff + totals.downOff)} 条升/降/新上榜信号、分类榜 ${GENRES.length} 类异动、Top10 均价 ${fmtUsd(globalTop10Avg)} 与 5 大区域对比，并给出下一交易日的量化观察名单。`;

const md = [];
md.push('---');
md.push(`title: "${title.replace(/"/g, "'")}"`);
md.push(`date: ${dataDate}`);
md.push(`data_date: ${dataDate}`);
md.push(`prev_date: ${prevDate}`);
md.push('type: daily-report');
md.push(`markets: ${totals.markets}`);
md.push(`rows: ${totals.rows}`);
md.push(`summary: "${summary.replace(/"/g, "'")}"`);
md.push('---');
md.push('');
md.push(
  `> 数据快照：${dataDate}（上一交易日基线：${prevDate}）· 覆盖 ${totals.markets} 个国家/地区的 App Store 买断付费榜 Top 500（美国区等 40 个店面）· 官方精确头部 + ≈ 校准推演尾部 · ${GENRES.length} 个分类榜 · 生成：PaidAppHunt 数据组`,
);
md.push('');

// 一、今日摘要
md.push('## 一、今日摘要（先看结论）');
md.push('');
const bullets = [];
bullets.push(
  `**跨国共振**：${momentum.length ? `${topMomentum.meta.name}（${topMomentum.meta.dev}，${topMomentum.meta.genreName || '未分类'}）在 ${topMomentum.offRises.length} 个市场的官方头部榜单同步上行，累计升幅 +${topMomentum.offSum} 位，最高单日 +${topMomentum.bestD} 位（${marketByCode.get(topMomentum.bestDMarket)?.zh || topMomentum.bestDMarket}）` : '今日没有出现跨 2 个以上市场同步上行的官方头部应用'}。`,
);
bullets.push(
  `**单市场爆点**：${topRiserSingle ? `${topRiserSingle.mk.zh}的《${topRiserSingle.r.meta.name}》单日跃升 +${topRiserSingle.r.d} 位至第 ${topRiserSingle.r.r} 名（${topRiserSingle.r.p}）` : '无'}${topCatMover ? `；分类榜最大异动来自${topCatMover.m.zh}的 ${topCatMover.s.g.zh} 榜，《${topCatMover.m.name}》上升 +${topCatMover.m.d} 位至第 ${topCatMover.m.r} 名` : ''}。`,
);
bullets.push(
  `**新上榜供给**：40 国 Top 500 共出现 ${fmtNum(totals.newOff)} 个官方头部新上榜位（另有 ${fmtNum(totals.newEst)} 个 ≈ 推演位次新进入者）；跨市场新上榜 App ${newAcross.length} 款（≥2 个市场官方新上榜）。`,
);
bullets.push(
  `**名次结构**：官方头部合计上升 ${fmtNum(totals.upOff)} 条、下降 ${fmtNum(totals.downOff)} 条、新上榜 ${fmtNum(totals.newOff)} 条；若计入 ≈ 推演尾，则上升 ${fmtNum(totals.upEst)} 条、下降 ${fmtNum(totals.downEst)} 条。单日换手强度 ${((totals.upOff + totals.downOff + totals.newOff) / Math.max(1, totals.overallOfficial)).toFixed(2)}（整体榜变动条数 / 整体榜官方头部样本量）。`,
);
bullets.push(
  `**价格结构**：各国 Top 10 的美元等值均价为 ${fmtUsd(globalTop10Avg)}，全榜（Top 500）均价 ${fmtUsd(globalAllAvg)}；Top 10 最贵市场为${priciest[0]?.zh || '—'}（${fmtUsd(priciest[0]?.avg)}），最低为${cheapest[0]?.zh || '—'}（${fmtUsd(cheapest[0]?.avg)}）。`,
);
bullets.push(
  `**分类热点**：官方头部换手率最高的分类是 ${catStats[0]?.g.zh || '—'}（上升率 ${((catStats[0]?.upRate || 0) * 100).toFixed(0)}%，${catStats[0]?.upOff || 0} 条上升 / ${catStats[0]?.officialRows || 0} 条官方样本），其次为 ${catStats[1]?.g.zh || '—'}（${((catStats[1]?.upRate || 0) * 100).toFixed(0)}%）与 ${catStats[2]?.g.zh || '—'}（${((catStats[2]?.upRate || 0) * 100).toFixed(0)}%）。`,
);
bullets.push(
  `**列表冠军**：在 40 国付费总榜登顶次数最多的应用是 ${chartKings[0] ? `${chartKings[0].meta.name}（${chartKings[0].top1.length} 国第 1）` : '—'}${chartKings[1] ? `，其次 ${chartKings[1].meta.name}（${chartKings[1].top1.length} 国）` : ''}；各国第 1 名合计覆盖 ${chartKings.reduce((s, a) => s + a.top1.length, 0)} 个国家/地区。`,
);
bullets.push(
  `**风险提示**：单日名次跃升存在榜单噪声（官方 RSS 头部仅约 99 行、店铺刷新有时间差），本报告把「官方头部」「≈ 推演尾」「跨市场共振」分栏列出，便于区分信号强度。`,
);
for (const b of bullets) md.push(`- ${b}`);
md.push('');

// 二、全局概览
md.push('## 二、全局概览：40 国付费榜今日异动');
md.push('');
md.push('| 指标 | 今日数值 | 口径说明 |');
md.push('| --- | ---: | --- |');
md.push(`| 覆盖国家/地区 | ${totals.markets} | 北美 3、拉美 4、欧洲 15、中东与非洲 4、亚太 14 |`);
md.push(`| 40 国整体付费榜 Top 500 榜位 | ${fmtNum(totals.rows)} | 每国 500 行 × 40 国（本报告主体） |`);
md.push(`| 其中：整体榜官方头部 / ≈ 推演尾 | ${fmtNum(totals.overallOfficial)} / ${fmtNum(totals.overallEst)} | 官方头部为 Apple RSS 直接返回的名次 |`);
md.push(`| 全站 15 个榜合计（整体 + 14 分类） | ${fmtNum(manifest.totalRows)} | 官方精确 ${fmtNum(manifest.officialRows)} 行 + ≈ 推演 ${fmtNum(manifest.estimatedRows)} 行；天气/社交付费库不足 500 款，标 bounded 全量列出 |`);
md.push(`| 官方头部上升 / 下降 / 新上榜 | ${fmtNum(totals.upOff)} / ${fmtNum(totals.downOff)} / ${fmtNum(totals.newOff)} | 与 ${prevDate} 快照逐 ID 比对，仅统计官方头部行 |`);
md.push(`| 推演尾上升 / 下降 / 新上榜 | ${fmtNum(totals.upEst)} / ${fmtNum(totals.downEst)} / ${fmtNum(totals.newEst)} | 仅作趋势参考，不构成官方排名变化 |`);
md.push(`| 各国 Top 10 美元均价 | ${fmtUsd(globalTop10Avg)} | 按当日汇率折算，仅计付费榜（含 $0.99 促销价） |`);
md.push(`| 全榜（Top 500）美元均价 | ${fmtUsd(globalAllAvg)} | 40 国 Top 500 行均值 |`);
md.push('');
md.push(
  `> 读法：官方头部（每国约 1–99 名）是 Apple RSS 直接返回的精确名次，可直接引用；≈ 推演尾（约第 100–500 名）是把同分类在其他国家的位次、以及该 App 在全部付费榜中的名次按中位比例校准后的估算位次，用于补齐 Top 500 的结构观察，不宜当作逐位精确的官方排名。`,
);
md.push('');

// 三、40 国速览
md.push('## 三、40 国/地区榜单速览');
md.push('');
md.push('按市场列出今日第 1 名、Top 10 美元均价、新上榜与上升条目（均为官方头部口径），以及单市场最大升幅应用。点击市场名查看完整 Top 500 榜单页。');
md.push('');
md.push('| # | 市场 | 冠军 App | 冠军价 | Top10 均价 | 新上榜 | 上升 | 最大升幅 App（Δ） |');
md.push('| ---: | --- | --- | ---: | ---: | ---: | ---: | --- |');
marketReports.forEach((m, i) => {
  const champ = m.top10[0];
  const topRiser = m.officialRisers[0];
  md.push(
    `| ${i + 1} | ${link(m.zh, `/rankings/${m.code}/`)} | ${cell(champ?.meta.name || '—')} | ${cell(champ?.p || '—')} | ${fmtUsd(m.top10avg)} | ${m.stat.newOff} | ${m.stat.upOff} | ${topRiser ? `${cell(topRiser.meta.name)}（+${topRiser.d}→#${topRiser.r}）` : '—'} |`,
  );
});
md.push('');

// 四、重点市场解读
md.push('## 四、重点市场深度解读');
md.push('');
const focusCodes = ['us', 'cn', 'jp', 'gb', 'de', 'fr', 'kr', 'hk', 'tw', 'in'];
const focusMarkets = focusCodes.map((c) => marketByCode.get(c)).filter(Boolean);
for (const m of focusMarkets) {
  md.push(`### ${m.zh}（${m.code.toUpperCase()}）· Top 10 与今日异动`);
  md.push('');
  const champ = m.top10[0];
  const riser = m.officialRisers[0];
  const faller = m.officialFallers[0];
  const newbie = m.officialNew[0];
  const parts = [];
  parts.push(
    `榜首为 ${champ ? `**${champ.meta.name}**（${champ.meta.dev}，${champ.p}${champ.d === 'new' ? '，新上榜' : champ.d > 0 ? `，较昨日 +${champ.d}` : champ.d < 0 ? `，较昨日 ${champ.d}` : '，与昨日持平'}）` : '—'}`,
  );
  parts.push(`Top 10 美元等值均价 ${fmtUsd(m.top10avg)}（40 国均值 ${fmtUsd(globalTop10Avg)}），全榜均价 ${fmtUsd(m.allAvg)}`);
  parts.push(`官方头部 ${m.stat.upOff} 条上升、${m.stat.downOff} 条下降、${m.stat.newOff} 条新上榜`);
  if (riser) parts.push(`最大升幅为《${riser.meta.name}》+${riser.d} 位至第 ${riser.r} 名（${riser.p}）`);
  if (newbie) parts.push(`新上榜最高位是《${newbie.meta.name}》空降第 ${newbie.r} 名（${newbie.p}）`);
  if (faller) parts.push(`最大跌幅为《${faller.meta.name}》${faller.d} 位至第 ${faller.r} 名`);
  md.push(`${parts.join('；')}。完整榜单见 [${m.zh} Top 500](/rankings/${m.code}/)。`);
  md.push('');
  md.push('| # | App | 开发者 | 价格 | USD | 较昨日 |');
  md.push('| ---: | --- | --- | ---: | ---: | ---: |');
  for (const row of m.top10) {
    md.push(
      `| ${row.r} | ${cell(row.meta.name)} | ${cell(row.meta.dev)} | ${cell(row.p)} | ${row.usd ? fmtUsd(row.usd) : '—'} | ${deltaLabel(row.d)} |`,
    );
  }
  md.push('');
  const gMovers = Object.entries(m.genreCharts)
    .map(([gid, gc]) => ({ g: GENRES.find((g) => g.id === gid), r: gc.risers[0] }))
    .filter((x) => x.g && x.r)
    .sort((a, b) => b.r.d - a.r.d)
    .slice(0, 3);
  if (gMovers.length) {
    md.push(
      `分类榜异动：${gMovers
        .map((x) => `${x.g.zh}榜《${x.r.meta.name}》+${x.r.d}→#${x.r.r}`)
        .join('；')}。`,
    );
    md.push('');
  }
}

// 五、上升榜
md.push('## 五、今日上升榜：跨国共振');
md.push('');
md.push(
  '口径：只统计「官方头部」行（无推演），同一 App 在 ≥2 个市场出现名次上升即进入共振榜；按上升市场数降序、累计升幅排序。共振意味着需求信号在多个独立店面同时出现，比单市场跳跃更可信。',
);
md.push('');
if (momentum.length) {
  md.push('| # | App | 开发者 | 分类 | 上升市场数 | 累计升幅 | 最高单日 | 代表市场（今日名次） |');
  md.push('| ---: | --- | --- | --- | ---: | ---: | ---: | --- |');
  momentum.slice(0, 15).forEach((a, i) => {
    const rep = marketReports
      .filter((m) => a.offRises.includes(m.code))
      .sort((x, y) => y.officialRisers.find((r) => r.id === a.id)?.d - x.officialRisers.find((r) => r.id === a.id)?.d)[0];
    const repRow = rep?.rows.find((r) => r.id === a.id);
    md.push(
      `| ${i + 1} | ${cell(a.meta.name)} | ${cell(a.meta.dev)} | ${cell(a.meta.genreName || '—')} | ${a.offRises.length} | +${a.offSum} | +${a.bestD} | ${rep ? `${rep.zh} #${repRow?.r ?? '—'}` : '—'} |`,
    );
  });
  md.push('');
  const m1 = momentum[0];
  md.push(
    `解读：${m1.meta.name}（${m1.meta.dev}）在 ${m1.offRises.map((c) => marketByCode.get(c)?.zh || c).join('、')} 同时上行，累计 +${m1.offSum} 位；${momentum[1] ? `紧随其后的是 ${momentum[1].meta.name}（${momentum[1].offRises.length} 个市场，+${momentum[1].offSum} 位）与 ${momentum[2]?.meta.name || '—'}（${momentum[2]?.offRises.length || 0} 个市场）` : ''}。这类跨店面同步通常对应版本更新、限时降价、被编辑推荐或社交平台二次传播，建议结合 App Store 版本记录与价格变动进一步核验。`,
  );
  md.push('');
} else {
  md.push('今日官方头部未出现跨 ≥2 个市场同步上升的应用（多数应用在单一店内波动），可关注下方推演尾的弱信号观察名单。');
  md.push('');
  if (momentumWatch.length) {
    md.push('| App | 开发者 | 分类 | 涉及上升/新上榜市场数 | 全榜最佳名次 |');
    md.push('| --- | --- | --- | ---: | ---: |');
    for (const a of momentumWatch) {
      md.push(
        `| ${cell(a.meta.name)} | ${cell(a.meta.dev)} | ${cell(a.meta.genreName || '—')} | ${a.offRises.length + a.estRises.length + a.offNews.length + a.estNews.length} | ${a.bestRank}（${marketByCode.get(a.bestRankMarket)?.zh || '—'}） |`,
      );
    }
    md.push('');
  }
}

// 六、新上榜
md.push('## 六、今日新上榜观察');
md.push('');
md.push('新上榜 = 该 App 今日出现在某国 Top 500，而上一交易日快照的同一榜单中没有它。跨市场新上榜（官方头部口径）通常是新品发布、首次冲榜或重新定价的结果。');
md.push('');
if (newAcross.length) {
  md.push('| # | App | 开发者 | 分类 | 新上榜市场数 | 最高名次 | 价格（最高名次市场） |');
  md.push('| ---: | --- | --- | --- | ---: | ---: | ---: |');
  newAcross.slice(0, 15).forEach((a, i) => {
    const rep = marketReports
      .filter((m) => a.offNews.includes(m.code))
      .sort((x, y) => {
        const rx = x.rows.find((r) => r.id === a.id)?.r ?? 9999;
        const ry = y.rows.find((r) => r.id === a.id)?.r ?? 9999;
        return rx - ry;
      })[0];
    const repRow = rep?.rows.find((r) => r.id === a.id);
    md.push(
      `| ${i + 1} | ${cell(a.meta.name)} | ${cell(a.meta.dev)} | ${cell(a.meta.genreName || '—')} | ${a.offNews.length} | ${a.bestRank}（${marketByCode.get(a.bestRankMarket)?.zh || '—'}） | ${cell(repRow?.p || '—')} |`,
    );
  });
  md.push('');
} else {
  md.push('今日没有在 ≥2 个市场官方头部同时新上榜的应用；以下列出单市场最高位的新上榜应用。');
  md.push('');
  const singles = marketReports
    .flatMap((m) => m.officialNew.slice(0, 2).map((r) => ({ m, r })))
    .sort((a, b) => a.r.r - b.r.r)
    .slice(0, 15);
  md.push('| 市场 | App | 开发者 | 空降名次 | 价格 | 分类 |');
  md.push('| --- | --- | --- | ---: | ---: | --- |');
  for (const { m, r } of singles) {
    md.push(
      `| ${m.zh} | ${cell(r.meta.name)} | ${cell(r.meta.dev)} | ${r.r} | ${cell(r.p)} | ${cell(r.meta.genreName || '—')} |`,
    );
  }
  md.push('');
}
if (newAcrossEst.length) {
  md.push(
    `推演尾的新进入者（仅作弱信号）：${newAcrossEst
      .slice(0, 6)
      .map((a) => `${a.meta.name}（${a.estNews.length} 市场）`)
      .join('、')}。这些行落在 ≈ 推演位次，尚未获得官方头部确认。`,
  );
  md.push('');
}

// 七、跌幅榜
md.push('## 七、今日跌幅榜');
md.push('');
md.push('| # | 市场 | App | 当前名次 | 名次变化 | 价格 | 分类 |');
md.push('| ---: | --- | --- | ---: | ---: | ---: | --- |');
const fallersFlat = marketReports
  .flatMap((m) => m.officialFallers.slice(0, 3).map((r) => ({ m, r })))
  .sort((a, b) => a.r.d - b.r.d)
  .slice(0, 12);
fallersFlat.forEach(({ m, r }, i) => {
  md.push(
    `| ${i + 1} | ${m.zh} | ${cell(r.meta.name)} | ${r.r} | ${r.d} | ${cell(r.p)} | ${cell(r.meta.genreName || '—')} |`,
  );
});
md.push('');
if (fallingAcross.length) {
  md.push(
    `跨市场走弱：${fallingAcross
      .slice(0, 6)
      .map((a) => `${a.meta.name}（${a.offFalls.length} 个市场官方头部下降）`)
      .join('、')}。若一款应用在多个市场同时下滑，往往与促销结束、竞品上新或季节需求退潮有关。`,
  );
  md.push('');
}

// 八、分类榜
md.push('## 八、分类榜异动：14 个分类横截面');
md.push('');
md.push(
  '口径：每个国家/地区的分类付费榜同样由「官方精确头部（约 84–100 行）+ ≈ 校准推演尾部」组成 Top 500；本表只把官方头部行计入上升/新上榜/下降，并给出官方头部里的最大单日升幅。',
);
md.push('');
md.push('| 分类 | 覆盖市场 | 官方样本 | 上升 / 新上榜 / 下降 | 上升率 | 最大升幅 App（市场，Δ） | 各国冠军分布（Top 3） |');
md.push('| --- | ---: | ---: | --- | ---: | --- | --- |');
for (const s of catStats) {
  const mv = s.movers[0];
  md.push(
    `| ${link(s.g.zh, `/category/${s.g.slug}/`)} | ${s.markets} | ${s.officialRows} | ${s.upOff} / ${s.newOff} / ${s.downOff} | ${(s.upRate * 100).toFixed(0)}% | ${mv ? `${cell(mv.name)}（${mv.zh} +${mv.d}→#${mv.r}）` : '—'} | ${s.top1Top.map(([n, c]) => `${cell(n)}×${c}`).join('、') || '—'} |`,
  );
}
md.push('');
const catNarrative = catStats.slice(0, 4).map(
  (s) =>
    `${s.g.zh}：上升 ${s.upOff} / 新上榜 ${s.newOff} / 下降 ${s.downOff}（上升率 ${(s.upRate * 100).toFixed(0)}%），最大升幅 ${s.movers[0] ? `${s.movers[0].name}（+${s.movers[0].d}）` : '—'}`,
);
md.push(`分类轮动速读 → ${catNarrative.join('；')}。上升条数多说明该分类内部换手活跃（新品或降价在抢位），并不等同于分类整体规模扩张；结合下节的冠军分布与价格带更能判断是「新供给冲击」还是「老品回潮」。`);
md.push('');
const newCatRows = catStats
  .filter((s) => s.newRows.length)
  .slice(0, 6)
  .map((s) => `${s.g.zh}（${s.newRows.slice(0, 3).map((r) => `${r.name}，${r.zh} #${r.r}`).join('；')}）`);
if (newCatRows.length) {
  md.push(`分类新上榜速览：${newCatRows.join('；')}。`);
  md.push('');
}

// 九、价格结构
md.push('## 九、价格结构：Top 10 均价与价格带');
md.push('');
md.push('| 维度 | 市场 / 区间 | 数值 |');
md.push('| --- | --- | ---: |');
md.push(`| 全 40 国 Top 10 均价 | 均值 | ${fmtUsd(globalTop10Avg)} |`);
priciest.forEach((p, i) => md.push(`| Top 10 最贵 #${i + 1} | ${p.zh} | ${fmtUsd(p.avg)} |`));
cheapest.forEach((p, i) => md.push(`| Top 10 最便宜 #${i + 1} | ${p.zh} | ${fmtUsd(p.avg)} |`));
md.push('');
md.push('40 国 Top 10 合计样本的价格带分布（美元等值，含当地促销价）：');
md.push('');
md.push('| 价格带 | Top 10 出现次数 | 占比 |');
md.push('| --- | ---: | ---: |');
for (const b of bucketCounts) {
  md.push(`| ${b.label} | ${b.n} | ${top10Total ? ((b.n / top10Total) * 100).toFixed(1) : '0.0'}% |`);
}
md.push('');
const lowShare = top10Total ? ((bucketCounts[0].n / top10Total) * 100).toFixed(1) : '0.0';
const highShare = top10Total ? (((bucketCounts[5].n + bucketCounts[6].n) / top10Total) * 100).toFixed(1) : '0.0';
md.push(
  `价格读数：$0.99 及以下的「引流价」占 Top 10 样本的 ${lowShare}%，$5 以上高客单占 ${highShare}%。付费榜 Top 10 仍以低价买断为主，说明在买断制里「低门槛冲动价 + 高口碑评分」是进入头部的最短路径；但高客单应用（$5–$10+）一旦上榜，通常凭专业工具属性拥有更稳定的留存与利润结构。`,
);
md.push('');

// 十、区域对比
md.push('## 十、区域对比：五大区域横截面');
md.push('');
md.push('| 区域 | 市场数 | 覆盖市场 | Top10 均价 | 官方上升 | 新上榜 | 下降 | 区域最大升幅 App |');
md.push('| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |');
for (const rg of regionStats) {
  md.push(
    `| ${rg.name} | ${rg.markets.length} | ${rg.markets.map((c) => marketByCode.get(c)?.zh || c).join('、')} | ${fmtUsd(rg.avg)} | ${rg.upOff} | ${rg.newOff} | ${rg.downOff} | ${rg.bestMover ? `${cell(rg.bestMover.name)}（${rg.bestMover.zh} +${rg.bestMover.d}→#${rg.bestMover.r}）` : '—'} |`,
  );
}
md.push('');
const regionMostUp = [...regionStats].sort((a, b) => b.upOff / Math.max(1, b.markets.length) - a.upOff / Math.max(1, a.markets.length))[0];
const regionMostNew = [...regionStats].sort((a, b) => b.newOff - a.newOff)[0];
md.push(
  `区域速读：按「单市场平均官方上升条数」计，换手最活跃的是${regionMostUp?.name || '—'}（${(regionMostUp ? regionMostUp.upOff / Math.max(1, regionMostUp.markets.length) : 0).toFixed(1)} 条/市场）；新上榜绝对量最高的是${regionMostNew?.name || '—'}（${regionMostNew?.newOff || 0} 条）。区域差异主要来自两方面：一是店面数量（欧洲 15 国样本最大），二是当地付费习惯与本地化供给密度。`,
);
md.push('');

// 十一、趋势推演
md.push('## 十一、趋势推演：下一交易日观察名单');
md.push('');
md.push('> 下方推演是基于单日排名变动的量化假设，用于排出人工复核的优先级，不是收入预测或投资建议。');
md.push('');
md.push('### 1. 共振延续观察（信号最强）');
md.push('');
if (momentum.length) {
  for (const a of momentum.slice(0, 6)) {
    md.push(
      `- **${a.meta.name}**（${a.meta.dev} · ${a.meta.genreName || '未分类'}）：${a.offRises.length} 个市场同步上升，累计 +${a.offSum} 位，最佳名次 #${a.bestRank}（${marketByCode.get(a.bestRankMarket)?.zh || '—'}）。推演：若 48 小时内维持 ≥2 个市场正动量，大概率进入下一交易日的跨市场观察榜；反之一旦回落至原位，多为限时促销或编辑推荐带来的脉冲。`,
    );
  }
} else {
  md.push('- 今日无跨市场共振应用，建议把注意力放在下方新上榜扩散与分类轮动两条线索。');
}
md.push('');
md.push('### 2. 新上榜扩散观察（供给端）');
md.push('');
if (newAcross.length) {
  for (const a of newAcross.slice(0, 6)) {
    md.push(
      `- **${a.meta.name}**（${a.meta.dev}）：在 ${a.offNews.length} 个市场官方头部新上榜，最高 #${a.bestRank}（${marketByCode.get(a.bestRankMarket)?.zh || '—'}）。推演：新品首日多国同时进榜通常伴随首发定价或媒体曝光，下一交易日重点看能否守住当前名次区间；若 3 日内跌破前 100，视为一次性冲榜。`,
    );
  }
} else {
  md.push('- 今日官方头部无跨市场新上榜应用；单市场新上榜以本地化小工具为主，扩散概率偏低。');
}
md.push('');
md.push('### 3. 分类轮动信号');
md.push('');
for (const s of catStats.slice(0, 5)) {
  const mv = s.movers[0];
  md.push(
    `- **${s.g.zh}**：官方头部 ${s.upOff} 升 / ${s.newOff} 新 / ${s.downOff} 降${mv ? `，领头 ${mv.name}（${mv.zh} +${mv.d}→#${mv.r}）` : ''}。推演：${s.upRate >= 0.35 ? '官方头部换手率偏高，新品/改价正在争夺分类前排，下一交易日关注领头应用是否带动同类的跨国跟随' : '换手率处于常态区间，分类头部格局相对稳定，短期难被单款新品撼动'}。`,
);
}
md.push('');
md.push('### 4. 高位回落与降温风险');
md.push('');
if (fallingAcross.length) {
  for (const a of fallingAcross.slice(0, 5)) {
    md.push(
      `- **${a.meta.name}**：在 ${a.offFalls.length} 个市场官方头部下降。推演：多市场同步回落往往意味着前期脉冲结束，短期反弹概率低，关注是否跌出官方头部进入 ≈ 推演区间。`,
    );
  }
} else {
  md.push('- 今日未出现跨多市场同步下降的应用；单市场跌幅榜集中在长尾推演位，对头部格局影响有限。');
}
md.push('');

// 十二、口径
md.push('## 十二、数据口径与使用说明');
md.push('');
md.push(`- **数据来源**：Apple App Store 公开 RSS 榜单（40 个店面 × Top Paid / Top Grossing / 14 个分类）与 iTunes Lookup 元数据；本报告基于 ${dataDate} 快照（抓取时间 ${snap.fetchedAt || dataDate}），基线为 ${prevDate} 快照。`);
md.push('- **Top 500 的构成**：每国全量付费榜由「官方精确头部（Apple RSS 实际返回名次，约 1–99 名）+ ≈ 校准推演尾部（约 100–500 名）」组成。推演方法：以同分类在其他 39 个店面的名次中位数、及该 App 在全部付费榜中的实际名次按比例校准；官网页面所有推演行均带 ≈ 标记与 Methodology 说明。');
md.push('- **官方头部 / 推演尾分栏**：名次变化（Δ）为今日名次与上一交易日快照的差值（正数=上升）；「新上榜」指上一交易日该榜无此 App。跨市场共振榜、新上榜榜主体只用官方头部行，避免推演误差放大。');
md.push(`- **分类覆盖**：${GENRES.length} 个分类分别为 ${GENRES.map((g) => `${g.zh}（${g.name}）`).join('、')}；天气（Weather）与社交（Social Networking）的付费应用库不足 500 款，相应分类页按实际可追踪数量全量列出并标注 bounded。`);
md.push('- **相关页面**：完整 40 国 × 14 分类 Top 500 榜单 → [Top 500 榜单总览](/rankings/)；各国整体榜 → `/rankings/<国家代码>/`；分类榜 → `/rankings/<国家代码>/<分类 slug>/`；付费 App 万字拆解 → [深度拆解](/teardown/)；全站搜索 → `/search`。');
md.push('- **免责声明**：付费榜反映的是下载/购买热度而非收入绝对值；单日名次受 Apple 刷新延迟、地区促销与汇率换算影响，推演结论仅供独立开发者选题与定价参考。');
md.push('');

const body = md.join('\n');
const wordCount = body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/\s+/g, '').length;

// Insert word_count into front matter (after summary line)
const finalMd = body.replace(/\n---\n\n/, `\nword_count: ${wordCount}\n---\n\n`);

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(outFile, finalMd, 'utf8');
console.log(
  `daily-report: wrote content/daily/${dataDate}.md (${wordCount} chars, ${totals.markets} markets, ${fmtNum(totals.rows)} rows, momentum=${momentum.length}, newAcross=${newAcross.length})`,
);
