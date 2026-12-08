import { useCallback, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'paidapphunt_watchlist_v1';

function readInitialIds(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function useWatchlist() {
  const [ids, setIds] = useState<string[]>(() => readInitialIds());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [ids]);

  const savedIds = useMemo<ReadonlySet<string>>(() => new Set(ids), [ids]);

  const isSaved = useCallback((appId: string) => savedIds.has(appId), [savedIds]);

  const toggleSaved = useCallback((appId: string) => {
    setIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [appId, ...prev],
    );
  }, []);

  return {
    savedIds,
    savedCount: ids.length,
    isSaved,
    toggleSaved,
  };
}
