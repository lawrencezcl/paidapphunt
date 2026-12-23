import { ArrowDownRight, ArrowUpRight, Bookmark, Download, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatCompactNumber, getAppAppearances } from '../lib/analytics';
import { formatAppHeadlinePrice, ratingSourceLabel } from '../lib/currency';
import { COPY, genreLabel } from '../lib/i18n';
import { diffSavedSnapshot, type SavedSnapshotMeta } from '../lib/opportunities';
import type { AppMeta, GlobalSnapshot, Locale, TagMeta, TagsPayload } from '../types';
import { AppIcon } from './AppIcon';

interface SavedViewProps {
  snapshot: GlobalSnapshot;
  savedIds: string[];
  savedMetaMap: Record<string, SavedSnapshotMeta>;
  tagsPayload?: TagsPayload | null;
  locale: Locale;
  onToggleSave: (id: string) => void;
  onClearSaved: () => void;
  onSelectApp: (app: AppMeta, countryKey: string | null) => void;
  onGoGlobe: () => void;
}

const MAX_COMPARE = 3;

export function SavedView({
  snapshot,
  savedIds,
  savedMetaMap,
  tagsPayload,
  locale,
  onToggleSave,
  onClearSaved,
  onSelectApp,
  onGoGlobe,
}: SavedViewProps) {
  const t = COPY[locale];
  const zh = locale === 'zh';
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [limitNotice, setLimitNotice] = useState(false);

  const items = useMemo(
    () => savedIds.map((id) => snapshot.apps[id]).filter((a): a is AppMeta => Boolean(a)),
    [savedIds, snapshot.apps],
  );

  const tagMap = useMemo(() => {
    const map = new Map<string, TagMeta>();
    if (tagsPayload?.tags) {
      for (const tag of tagsPayload.tags) map.set(tag.id, tag);
    }
    return map;
  }, [tagsPayload]);

  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => items.some((a) => a.id === id)),
    [selectedIds, items],
  );

  const compareApps = useMemo(
    () =>
      activeSelectedIds
        .map((id) => snapshot.apps[id])
        .filter((a): a is AppMeta => Boolean(a)),
    [activeSelectedIds, snapshot.apps],
  );

  const toggleCompare = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        setLimitNotice(false);
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= MAX_COMPARE) {
        setLimitNotice(true);
        return prev;
      }
      setLimitNotice(false);
      return [...prev, id];
    });
  };

  const getTagLabels = (appId: string, limit = 3): string[] => {
    const ids = tagsPayload?.appTags?.[appId];
    if (!ids?.length) return [];
    const out: string[] = [];
    for (const id of ids) {
      const m = tagMap.get(id);
      if (m) out.push(zh ? m.labelZh : m.labelEn);
      if (out.length >= limit) break;
    }
    return out;
  };

  const handleExport = () => {
    const payload = items.map((app) => ({
      ...app,
      savedSnapshot: savedMetaMap[app.id] ?? null,
      appearances: getAppAppearances(snapshot, app.id),
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paidapphunt-saved-${snapshot.fetchedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.savedTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--fg-muted)' }}>
            {zh
              ? '免登录保存在本地浏览器，自动对比收藏时快照（价格/版本/排名异动），勾选 2–3 款可并排对比。'
              : t.savedSubtitle}
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
            >
              <Download className="h-3.5 w-3.5" />
              {t.exportJson}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                onClearSaved();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', color: 'var(--bad)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.clearSaved}
            </button>
          </div>
        )}
      </div>

      {/* Compare status hint */}
      {items.length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
          <span>
            {zh
              ? `已选 ${activeSelectedIds.length} / ${MAX_COMPARE} 款用于并排对比`
              : `Selected ${activeSelectedIds.length} / ${MAX_COMPARE} apps to compare`}
            {limitNotice && (
              <span className="ml-2 font-semibold" style={{ color: 'var(--hot)' }}>
                {zh ? '最多同时对比 3 个应用' : 'You can compare up to 3 apps at once'}
              </span>
            )}
          </span>
          {activeSelectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                setLimitNotice(false);
              }}
              className="underline cursor-pointer"
              style={{ color: 'var(--cool)' }}
            >
              {zh ? '清空勾选' : 'Clear selection'}
            </button>
          )}
        </div>
      )}

      {/* Side-by-side comparison table (2–3 selected apps) */}
      {compareApps.length >= 2 && (
        <section
          aria-label={zh ? '应用并排对比表' : 'App comparison table'}
          className="overflow-hidden rounded-2xl border"
          style={{ borderColor: 'var(--border-strong)', background: 'var(--surface-solid)' }}
        >
          <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}>
            <h2 className="text-xs font-bold" style={{ color: 'var(--fg)' }}>
              {zh ? `并排对比（${compareApps.length} 款）` : `Side-by-side comparison (${compareApps.length})`}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                  <th className="w-32 px-4 py-3 font-medium" style={{ color: 'var(--fg-muted)' }}>
                    {zh ? '对比项' : 'Metric'}
                  </th>
                  {compareApps.map((app) => (
                    <th key={app.id} className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <AppIcon name={app.name} src={app.icon} size="xs" />
                        <div className="min-w-0">
                          <div className="truncate font-bold" style={{ color: 'var(--fg)' }}>
                            {app.name}
                          </div>
                          <div className="truncate font-normal text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            {app.developer}
                          </div>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '价格' : 'Price'}</td>
                  {compareApps.map((app) => (
                    <td key={app.id} className="px-4 py-2.5 font-mono-num font-bold" style={{ color: 'var(--accent)' }}>
                      {formatAppHeadlinePrice(app)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '评分（来源）' : 'Rating (source)'}</td>
                  {compareApps.map((app) => (
                    <td key={app.id} className="px-4 py-2.5 font-mono-num" style={{ color: 'var(--fg)' }}>
                      {app.rating && app.ratingCount > 0 ? (
                        <span>
                          {app.rating.toFixed(1)}★ ({formatCompactNumber(app.ratingCount)}) ·{' '}
                          <span className="font-sans text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            {ratingSourceLabel(app.storeUrl, locale)}
                          </span>
                        </span>
                      ) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '覆盖国家数' : 'Countries'}</td>
                  {compareApps.map((app) => {
                    const count = new Set(getAppAppearances(snapshot, app.id).map((a) => a.countryKey)).size;
                    return (
                      <td key={app.id} className="px-4 py-2.5 font-mono-num" style={{ color: 'var(--fg)' }}>
                        {count} / {snapshot.countryCount}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '当前版本' : 'Version'}</td>
                  {compareApps.map((app) => (
                    <td key={app.id} className="px-4 py-2.5 font-mono-num" style={{ color: 'var(--fg)' }}>
                      {app.version ? `v${app.version}` : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '更新时间' : 'Updated'}</td>
                  {compareApps.map((app) => (
                    <td key={app.id} className="px-4 py-2.5 font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                      {app.updatedDate || '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--fg-muted)' }}>{zh ? '场景标签' : 'Tags'}</td>
                  {compareApps.map((app) => {
                    const labels = getTagLabels(app.id, 3);
                    return (
                      <td key={app.id} className="px-4 py-2.5">
                        {labels.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {labels.map((lbl) => (
                              <span
                                key={lbl}
                                className="rounded-md border px-1.5 py-0.5 text-[10px]"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
                              >
                                {lbl}
                              </span>
                            ))}
                          </div>
                        ) : '—'}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {items.length === 0 ? (
        <div
          className="rounded-2xl border p-12 text-center space-y-4"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}
        >
          <Bookmark className="mx-auto h-7 w-7 opacity-40" />
          <p className="mx-auto max-w-sm text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.savedEmpty}
          </p>
          <button
            type="button"
            onClick={onGoGlobe}
            className="rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {t.savedGoGlobe}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((app) => {
            const apps = getAppAppearances(snapshot, app.id);
            const best = apps[0];
            const marketCount = new Set(apps.map((a) => a.countryKey)).size;
            const savedMeta = savedMetaMap[app.id];
            const diff = diffSavedSnapshot(savedMeta, app, apps);
            const checked = activeSelectedIds.includes(app.id);
            const disabled = !checked && activeSelectedIds.length >= MAX_COMPARE;

            return (
              <div
                key={app.id}
                className="flex flex-col justify-between gap-3.5 rounded-2xl border p-4 cursor-pointer transition-colors hover:opacity-95"
                style={{
                  borderColor: checked ? 'var(--accent)' : 'var(--border)',
                  background: 'var(--surface-solid)',
                }}
                onClick={() => onSelectApp(app, best?.countryKey ?? null)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3 min-w-0">
                    <AppIcon name={app.name} src={app.icon} size="md" />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-bold" style={{ color: 'var(--fg)' }}>
                        {app.name}
                      </h2>
                      <p className="truncate text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                        {app.developer} · {genreLabel(app.genreId, locale, app.genreName)}
                      </p>
                    </div>
                  </div>
                  <label
                    onClick={(e) => e.stopPropagation()}
                    title={disabled ? (zh ? '最多同时对比 3 个应用' : 'Max 3 apps') : (zh ? '勾选对比' : 'Select to compare')}
                    className={`flex items-center gap-1 shrink-0 rounded-md border px-1.5 py-1 text-[10px] ${
                      disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                    style={{
                      borderColor: checked ? 'var(--accent)' : 'var(--border)',
                      color: checked ? 'var(--accent)' : 'var(--fg-muted)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleCompare(app.id)}
                      className="h-3 w-3 accent-amber-500"
                    />
                    <span>{zh ? '对比' : 'Cmp'}</span>
                  </label>
                </div>

                {/* Live Change Tracking Badges (PAH-R11) */}
                {diff && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-num">
                    {diff.rankDelta !== null && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold"
                        style={{
                          background: diff.rankDelta > 0
                            ? 'color-mix(in srgb, var(--good) 14%, transparent)'
                            : 'color-mix(in srgb, var(--bad) 14%, transparent)',
                          color: diff.rankDelta > 0 ? 'var(--good)' : 'var(--bad)',
                        }}
                      >
                        {diff.rankDelta > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                        {zh ? '排名' : 'Rank'} {diff.rankDelta > 0 ? `↑${diff.rankDelta}` : `↓${Math.abs(diff.rankDelta)}`}
                      </span>
                    )}
                    {diff.versionChanged && (
                      <span
                        className="rounded-md px-1.5 py-0.5 font-semibold"
                        style={{ background: 'color-mix(in srgb, var(--cool) 14%, transparent)', color: 'var(--cool)' }}
                      >
                        v{diff.versionChanged.from} → v{diff.versionChanged.to}
                      </span>
                    )}
                    {diff.priceChanged && (
                      <span
                        className="rounded-md px-1.5 py-0.5 font-semibold"
                        style={{ background: 'color-mix(in srgb, var(--hot) 14%, transparent)', color: 'var(--hot)' }}
                      >
                        {diff.priceChanged.from} → {diff.priceChanged.to}
                      </span>
                    )}
                    {diff.reachDelta !== null && (
                      <span
                        className="rounded-md px-1.5 py-0.5 font-semibold"
                        style={{ background: 'var(--surface-muted)', color: 'var(--fg)' }}
                      >
                        {diff.reachDelta > 0 ? `+${diff.reachDelta}` : diff.reachDelta} {zh ? '国' : 'mkts'}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-bold" style={{ color: 'var(--accent)' }}>
                    {formatAppHeadlinePrice(app)}
                  </span>
                  <span className="inline-flex items-center gap-1" style={{ color: 'var(--fg-muted)' }} title={ratingSourceLabel(app.storeUrl, locale)}>
                    <Star className="h-3 w-3 fill-current" style={{ color: 'var(--accent)' }} />
                    {app.rating ?? '—'} ({formatCompactNumber(app.ratingCount)})
                  </span>
                  <span style={{ color: 'var(--fg-muted)' }}>
                    {marketCount} {t.countriesLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                  <span className="font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                    {app.version ? `v${app.version} · ` : ''}
                    {app.updatedDate || '—'}
                    {savedMeta?.savedAt && (
                      <span className="ml-1 opacity-65">({zh ? '藏于' : 'saved'} {savedMeta.savedAt})</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSave(app.id);
                    }}
                    className="font-medium cursor-pointer"
                    style={{ color: 'var(--bad)' }}
                  >
                    {t.remove}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
