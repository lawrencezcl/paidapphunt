import { Bookmark, Flame, Sparkles, Star, TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import { formatCompactNumber } from '../lib/analytics';
import { ratingSourceLabel } from '../lib/currency';
import { computeOpportunityRadar, type OpportunityItem } from '../lib/opportunities';
import type { AppMeta, GlobalSnapshot, Locale, TagMeta, TagsPayload } from '../types';
import { AppIcon } from './AppIcon';
import { TagStrip } from './TagStrip';

interface OpportunityRadarProps {
  snapshot: GlobalSnapshot;
  tagsPayload: TagsPayload | null;
  teardownCount: number;
  trueNewIds?: ReadonlySet<string> | null;
  locale: Locale;
  savedSet: ReadonlySet<string>;
  onToggleSave: (id: string) => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
}

export function OpportunityRadar({
  snapshot,
  tagsPayload,
  teardownCount,
  trueNewIds = null,
  locale,
  savedSet,
  onToggleSave,
  onSelectApp,
}: OpportunityRadarProps) {
  const radar = useMemo(() => computeOpportunityRadar(snapshot, 8, trueNewIds), [snapshot, trueNewIds]);

  const tagMap = useMemo(() => {
    const map = new Map<string, TagMeta>();
    if (tagsPayload?.tags) {
      for (const tag of tagsPayload.tags) map.set(tag.id, tag);
    }
    return map;
  }, [tagsPayload]);

  const getAppTags = (appId: string): TagMeta[] => {
    const ids = tagsPayload?.appTags?.[appId];
    if (!ids?.length) return [];
    const out: TagMeta[] = [];
    for (const id of ids) {
      const meta = tagMap.get(id);
      if (meta && meta.indexable) out.push(meta);
      if (out.length >= 2) break;
    }
    return out;
  };

  const zh = locale === 'zh';

  const sections: Array<{
    key: string;
    title: string;
    subtitle: string;
    icon: typeof Sparkles;
    accent: string;
    items: OpportunityItem[];
  }> = [
    {
      key: 'new',
      title: zh ? '今日新上榜（NEW）' : 'New Chart Entries (NEW)',
      subtitle: zh
        ? `对比上次快照新进入 40 国付费榜的应用（按最高排名排序）`
        : 'Paid apps newly entering 40-country charts since the prior snapshot',
      icon: Sparkles,
      accent: 'var(--cool)',
      items: radar.newEntries,
    },
    {
      key: 'low-rating',
      title: zh ? '低评高覆（可改良机会）' : 'Low Rating, High Reach',
      subtitle: zh
        ? '评分 < 4.2★ 且覆盖 ≥ 3 个市场：刚需已验证、体验仍有优化空间'
        : 'Rating < 4.2★ across 3+ markets: proven demand with room to improve',
      icon: Flame,
      accent: 'var(--hot)',
      items: radar.lowRatingHighReach,
    },
    {
      key: 'low-rev-top10',
      title: zh ? '少评冲前十（验证刚需）' : 'Low Reviews in Top 10',
      subtitle: radar.lowReviewUsedFallback
        ? zh
          ? `Top 10 中满足 < ${radar.lowReviewThreshold} 评分样本不足 6 款，已按评分量升序展示`
          : `Fewer than 6 Top 10 apps under ${radar.lowReviewThreshold} ratings; sorted by ascending review count`
        : zh
          ? `进入付费榜 Top 10 但评分数 < ${radar.lowReviewThreshold}：轻量验证、高增速黑马`
          : `Ranking in Top 10 with < ${radar.lowReviewThreshold} ratings`,
      icon: TrendingUp,
      accent: 'var(--good)',
      items: radar.lowReviewTop10,
    },
  ];

  return (
    <section
      aria-label={zh ? '机会雷达与场景标签' : 'Opportunity radar and tags'}
      className="border-t px-4 py-8 sm:px-6 lg:px-8 space-y-8"
      style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
    >
      <div className="mx-auto max-w-[1440px] space-y-8">
        {/* Scenario Tag Pills (PAH-R09) */}
        <div className="space-y-2">
          <TagStrip
            tagsPayload={tagsPayload}
            locale={locale}
            label={zh ? '场景标签 →' : 'Tags →'}
          />
        </div>

        {/* Radar Header */}
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
              {zh ? '今日机会雷达' : 'Opportunity Radar'}
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
              {zh
                ? `基于 ${snapshot.fetchedDate} 的 40 国 App Store 付费榜真实快照筛选（已排除免费项）。`
                : `Filtered from the ${snapshot.fetchedDate} 40-country paid chart snapshot (free apps excluded).`}
            </p>
          </div>
          <a
            href="/teardown/"
            className="text-xs font-semibold hover:underline whitespace-nowrap"
            style={{ color: 'var(--cool)' }}
          >
            {zh ? `阅读 ${teardownCount || '全部'} 篇万字深度拆解 →` : `Read ${teardownCount || 'all'} deep teardowns →`}
          </a>
        </div>

        {/* 3 Opportunity Rows */}
        {sections.map((section) => {
          const Icon = section.icon;
          if (section.items.length === 0) return null;
          return (
            <div key={section.key} className="space-y-3">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold" style={{ color: 'var(--fg)' }}>
                  <Icon className="h-4 w-4 shrink-0" style={{ color: section.accent }} />
                  {section.title}
                </h3>
                <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                  {section.subtitle}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {section.items.map((item) => {
                  const saved = savedSet.has(item.app.id);
                  const tags = getAppTags(item.app.id);
                  const hasRating = item.app.rating !== null && item.app.rating > 0;
                  return (
                    <div
                      key={`${section.key}-${item.app.id}`}
                      className="group relative flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors hover:bg-[var(--surface-muted)]"
                      style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
                    >
                      <div className="flex items-start gap-3 pr-8">
                        <a
                          href={`/app/${item.app.id}/`}
                          onClick={(e) => {
                            if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                              e.preventDefault();
                              onSelectApp(item.app, item.bestCountryKey);
                            }
                          }}
                          className="shrink-0"
                        >
                          <AppIcon name={item.app.name} src={item.app.icon} size="md" />
                        </a>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <a
                            href={`/app/${item.app.id}/`}
                            className="block truncate text-sm font-bold hover:underline"
                            style={{ color: 'var(--fg)' }}
                          >
                            {item.app.name}
                          </a>
                          <div className="truncate text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            {item.app.developer}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-1 text-xs font-mono-num">
                            <span className="font-bold" style={{ color: 'var(--accent)' }}>
                              {item.priceLabel}
                            </span>
                            <span style={{ color: 'var(--fg-muted)' }}>
                              #{item.bestRank} · {item.countryCount} {zh ? '国' : 'mkts'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleSave(item.app.id)}
                        aria-label={saved ? (zh ? '已收藏' : 'Saved') : (zh ? '收藏应用' : 'Save app')}
                        className="absolute top-3.5 right-3.5 inline-flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer transition-colors"
                        style={{
                          borderColor: saved ? 'var(--accent)' : 'var(--border)',
                          background: saved ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'var(--surface)',
                          color: saved ? 'var(--accent)' : 'var(--fg-muted)',
                        }}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                      </button>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 text-[11px]" style={{ borderColor: 'var(--border)' }}>
                        <span
                          className="inline-flex items-center gap-1 font-mono-num"
                          style={{ color: hasRating && item.app.rating! < 4.2 ? 'var(--hot)' : 'var(--fg-muted)' }}
                        >
                          {hasRating ? (
                            <>
                              <Star className="h-3 w-3 fill-current" style={{ color: item.app.rating! < 4.2 ? 'var(--hot)' : 'var(--accent)' }} />
                              {item.app.rating!.toFixed(1)}
                              <span className="opacity-70">({formatCompactNumber(item.app.ratingCount)})</span>
                              <span className="font-sans text-[10px] opacity-65">
                                {ratingSourceLabel(item.app.storeUrl, locale)}
                              </span>
                            </>
                          ) : (
                            <span>{zh ? '暂无评分' : 'No ratings'}</span>
                          )}
                        </span>

                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => (
                              <a
                                key={tag.id}
                                href={`/tag/${tag.id}/`}
                                className="rounded-md border px-1.5 py-0.5 text-[10px] leading-none hover:underline"
                                style={{
                                  borderColor: 'var(--border)',
                                  background: 'var(--surface-muted)',
                                  color: 'var(--fg-muted)',
                                }}
                              >
                                {zh ? tag.labelZh : tag.labelEn}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
