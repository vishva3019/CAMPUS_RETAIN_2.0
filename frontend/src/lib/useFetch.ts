import { useCallback, useEffect, useState } from "react";
import { api, readCachedGet, writeCachedGet } from "./api";

/** GET a URL; renders cached response immediately (stale-while-revalidate) and refreshes. */
export function useFetch<T>(url: string | null) {
  const cached = url ? readCachedGet<T>(url) : null;
  const [data, setData] = useState<T | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url && cached === null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const hit = readCachedGet<T>(url);
    if (hit !== null) {
      setData(hit);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    api.get<T>(url)
      .then((d) => {
        writeCachedGet(url, d);
        if (!cancelled) setData(d);
      })
      .catch((e: Error) => {
        if (!cancelled && hit === null) setError(e.message);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [url, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, setData };
}
