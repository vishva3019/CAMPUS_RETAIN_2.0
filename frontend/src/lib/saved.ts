import { useCallback, useEffect, useState } from "react";

const EVT = "cr:saved-changed";

function storageKey(userId?: number) {
  return userId ? `cr_saved_items_${userId}` : "cr_saved_items";
}

export function readSavedIds(userId?: number): number[] {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
}

export function toggleSavedId(id: number, userId?: number): number[] {
  const current = readSavedIds(userId);
  const next = current.includes(id) ? current.filter((x) => x !== id) : [id, ...current];
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    /* ignore blocked storage */
  }
  window.dispatchEvent(new CustomEvent(EVT));
  return next;
}

export function useSavedItems(userId?: number) {
  const [ids, setIds] = useState<number[]>(() => readSavedIds(userId));

  useEffect(() => {
    setIds(readSavedIds(userId));
    const sync = () => setIds(readSavedIds(userId));
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [userId]);

  const toggle = useCallback((id: number) => {
    setIds(toggleSavedId(id, userId));
  }, [userId]);

  const isSaved = useCallback((id: number) => ids.includes(id), [ids]);

  return { ids, toggle, isSaved };
}
