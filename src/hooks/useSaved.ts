import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SavedSnapshotMeta } from '../lib/opportunities';

const KEY = 'paidapphunt_saved_v2';
const META_KEY = 'paidapphunt_saved_meta_v1';

function readInitialIds(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && typeof x.id === 'string' ? x.id : null))
      .filter((x): x is string => Boolean(x));
  } catch {
    return [];
  }
}

function readInitialMeta(): Record<string, SavedSnapshotMeta> {
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SavedSnapshotMeta>;
  } catch {
    return {};
  }
}

export function useSaved() {
  const [ids, setIds] = useState<string[]>(() => readInitialIds());
  const [metaMap, setMetaMap] = useState<Record<string, SavedSnapshotMeta>>(() => readInitialMeta());

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }, [ids]);

  useEffect(() => {
    try {
      window.localStorage.setItem(META_KEY, JSON.stringify(metaMap));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }, [metaMap]);

  const savedSet = useMemo(() => new Set(ids), [ids]);
  const isSaved = useCallback((id: string) => savedSet.has(id), [savedSet]);
  const getSavedMeta = useCallback((id: string) => metaMap[id], [metaMap]);

  const toggleSaved = useCallback((id: string, meta?: SavedSnapshotMeta | null) => {
    setIds((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        setMetaMap((m) => {
          if (!(id in m)) return m;
          const next = { ...m };
          delete next[id];
          return next;
        });
        return prev.filter((x) => x !== id);
      }
      if (meta) {
        setMetaMap((m) => ({ ...m, [id]: meta }));
      }
      return [id, ...prev];
    });
  }, []);

  const hydrateMissingMeta = useCallback((entries: Record<string, SavedSnapshotMeta>) => {
    if (Object.keys(entries).length === 0) return;
    setMetaMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [id, meta] of Object.entries(entries)) {
        if (!next[id]) {
          next[id] = meta;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const clearSaved = useCallback(() => {
    setIds([]);
    setMetaMap({});
  }, []);

  return {
    savedIds: ids,
    savedSet,
    savedCount: ids.length,
    savedMetaMap: metaMap,
    isSaved,
    getSavedMeta,
    toggleSaved,
    hydrateMissingMeta,
    clearSaved,
  };
}
