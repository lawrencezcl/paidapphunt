import { useMemo } from 'react';
import type { Locale, TagMeta, TagsPayload } from '../types';

const PRIORITY_TAG_ORDER = [
  'offline',
  'voice-transcribe',
  'scanner-ocr',
  'password-vault',
  'proxy-vpn',
  'price-under-3',
  'price-25-plus',
];

interface TagStripProps {
  tagsPayload: TagsPayload | null;
  locale: Locale;
  label?: string;
}

export function TagStrip({ tagsPayload, locale, label }: TagStripProps) {
  const orderedTags = useMemo<TagMeta[]>(() => {
    if (!tagsPayload?.tags?.length) return [];
    const indexable = tagsPayload.tags.filter((t) => t.indexable);
    const priorityRank = new Map(PRIORITY_TAG_ORDER.map((id, idx) => [id, idx]));
    return [...indexable].sort((a, b) => {
      const pa = priorityRank.has(a.id) ? priorityRank.get(a.id)! : 999;
      const pb = priorityRank.has(b.id) ? priorityRank.get(b.id)! : 999;
      if (pa !== pb) return pa - pb;
      return b.count - a.count || a.id.localeCompare(b.id);
    });
  }, [tagsPayload]);

  if (orderedTags.length === 0) return null;

  return (
    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
      {label && (
        <a
          href="/tag/"
          className="shrink-0 text-[11px] font-semibold uppercase tracking-wider hover:underline whitespace-nowrap"
          style={{ color: 'var(--fg-muted)' }}
        >
          {label}
        </a>
      )}
      {orderedTags.map((tag, idx) => {
        const isPriority = idx < PRIORITY_TAG_ORDER.length;
        return (
          <a
            key={tag.id}
            href={`/tag/${tag.id}/`}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors hover:opacity-85"
            style={{
              borderColor: isPriority
                ? 'color-mix(in srgb, var(--accent) 42%, transparent)'
                : 'var(--border)',
              background: isPriority
                ? 'color-mix(in srgb, var(--accent) 10%, transparent)'
                : 'var(--surface-solid)',
              color: isPriority ? 'var(--accent)' : 'var(--fg)',
            }}
          >
            <span>{locale === 'zh' ? tag.labelZh : tag.labelEn}</span>
            <span className="font-mono-num text-[10px] opacity-65">{tag.count}</span>
          </a>
        );
      })}
    </div>
  );
}
