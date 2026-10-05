import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/** Minimum gap between automatic reloads (screen open, tab return). Manual Refresh and saves bypass it. */
export const AUTO_REFRESH_MIN_MS = 15_000;

type Loader = () => Promise<void>;

interface RefreshState {
  loading: boolean;
  lastUpdated: Date | null;
  failed: boolean;
  /** Register a loader for the visible screen (a screen may have several). Returns an unregister function. */
  register: (loader: Loader) => () => void;
  refresh: (opts?: { automatic?: boolean }) => Promise<void>;
}

const RefreshContext = createContext<RefreshState | null>(null);

export function RefreshProvider({ children }: { children: ReactNode }) {
  const loaders = useRef(new Set<Loader>());
  const lastAutoRef = useRef(0);
  const inFlight = useRef(false);
  // Loads requested while others run (e.g. a new screen opened) are queued, not dropped.
  const queue = useRef(new Set<Loader>());
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);

  const run = useCallback(async (which: Loader[]) => {
    which.forEach((l) => queue.current.add(l));
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      while (queue.current.size > 0) {
        const batch = [...queue.current].filter((l) => loaders.current.has(l));
        queue.current.clear();
        if (batch.length === 0) break;
        const results = await Promise.allSettled(batch.map((l) => l()));
        if (results.some((r) => r.status === "rejected")) {
          // Keep existing data on screen; the topbar shows the failure.
          setFailed(true);
        } else {
          setFailed(false);
          setLastUpdated(new Date());
        }
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async ({ automatic = false } = {}) => {
    if (loaders.current.size === 0) return;
    const now = Date.now();
    if (automatic && now - lastAutoRef.current < AUTO_REFRESH_MIN_MS) return;
    lastAutoRef.current = now;
    await run([...loaders.current]);
  }, [run]);

  const register = useCallback((loader: Loader) => {
    loaders.current.add(loader);
    // Opening a screen always loads its data; only tab-return reloads are throttled.
    lastAutoRef.current = Date.now();
    void run([loader]);
    return () => {
      loaders.current.delete(loader);
    };
  }, [run]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh({ automatic: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  return (
    <RefreshContext.Provider value={{ loading, lastUpdated, failed, register, refresh }}>
      {children}
    </RefreshContext.Provider>
  );
}

export function useRefresh() {
  const ctx = useContext(RefreshContext);
  if (!ctx) throw new Error("useRefresh must be used inside RefreshProvider");
  return ctx;
}
