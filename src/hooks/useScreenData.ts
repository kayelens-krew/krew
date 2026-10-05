import { useCallback, useEffect, useRef, useState } from "react";
import { useRefresh } from "@/hooks/useRefresh";
import { friendlyError } from "@/lib/errors";

/**
 * Loads a screen's data through the shared refresh controller: loads on open, on tab
 * return (throttled) and on Refresh. On failure the last good data stays on screen and
 * `error` explains what happened.
 */
export function useScreenData<T>(fetcher: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { register, refresh } = useRefresh();
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await fetcherRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      throw e;
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- callers pass their own deps
  }, deps);

  useEffect(() => register(load), [register, load]);

  const reload = useCallback(() => refresh(), [refresh]);
  return { data, error, loading, reload, setData };
}
