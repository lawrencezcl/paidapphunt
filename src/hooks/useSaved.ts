import { useCallback, useEffect, useMemo, useState } from 'react';

const KEY = 'paidapphunt_saved_v2';

function readInitial(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function useSaved() {
  const [ids, setIds] = useState<string[]>(() => readInitial());

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }, [ids]);

  const savedSet = useMemo(() => new Set(ids), [ids]);
  const isSaved = useCallback((id: string) => savedSet.has(id), [savedSet]);
  const toggleSaved = useCallback((id: string) => {
    setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));
  }, []);
  const clearSaved = useCallback(() => setIds([]), []);

  return { savedIds: ids, savedSet, savedCount: ids.length, isSaved, toggleSaved, clearSaved };
}
