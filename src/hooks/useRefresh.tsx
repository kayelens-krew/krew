import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/** Minimum gap between automatic reloads (screen open, tab return). Manual Refresh and saves bypass it. */
export const AUTO_REFRESH_MIN_MS = 15_000;

type Loader = () => Promise<void>;

interface RefreshState {
  loading: boolean;
  lastUpdated: Date | null;
  failed: boolean;
  /** Register the current screen's loader. Returns an unregister function. */
  register: (loader: Loader) => () => void;
  refresh: (opts?: { automatic?: boolean }) => Promise<void>;
}

const RefreshContext = createContext<RefreshState | null>(null);

export function RefreshProvider({ children }: { children: ReactNode }) {
  const loaderRef = useRef<Loader | null>(null);
  const lastAutoRef = useRef(0);
  const inFlight = useRef(false);
  // A load requested while another runs (e.g. a new screen opened) is queued, not dropped.
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);

  const run = useCallback(async () => {
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    setLoading(true);
    try {
      do {
        pending.current = false;
        const loader = loaderRef.current;
        if (!loader) break;
        try {
          await loader();
          setFailed(false);
          setLastUpdated(new Date());
        } catch {
          // Keep existing data on screen; the topbar shows the failure.
          setFailed(true);
        }
      } while (pending.current);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async ({ automatic = false } = {}) => {
    if (!loaderRef.current) return;
    const now = Date.now();
    if (automatic && now - lastAutoRef.current < AUTO_REFRESH_MIN_MS) return;
    lastAutoRef.current = now;
    await run();
  }, [run]);

  const register = useCallback((loader: Loader) => {
    loaderRef.current = loader;
    // Opening a screen always loads its data; only tab-return reloads are throttled.
    lastAutoRef.current = Date.now();
    void run();
    return () => {
      if (loaderRef.current === loader) loaderRef.current = null;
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
