import { useEffect } from "react";
import { useRouteError } from "react-router-dom";
import { Notice } from "@/components/kova/Notice";

const RELOAD_KEY = "kayelens.reloadedForUpdate";

/** Called after a screen loads fine, so the next deploy can reload once again. */
export function clearUpdateReload() {
  try { sessionStorage.removeItem(RELOAD_KEY); } catch { /* storage unavailable */ }
}

/** A screen's code file is gone, usually because a new version was deployed while the tab was open. */
export function isStaleChunkError(err: unknown) {
  const msg = (err as { message?: string } | null)?.message ?? String(err ?? "");
  return /dynamically imported module|importing a module script failed|error loading dynamically imported|loading chunk .* failed/i.test(msg);
}

/**
 * Route error screen. After a deploy, the first screen that loads on demand can fail
 * because its old file was replaced; reloading once picks up the new version. Any other
 * error (or a second failure) shows a plain message with a way out.
 */
export function RouteError() {
  const error = useRouteError();
  const stale = isStaleChunkError(error);
  let reloaded = false;
  try { reloaded = sessionStorage.getItem(RELOAD_KEY) === "1"; } catch { /* storage unavailable */ }
  const autoReload = stale && !reloaded;

  useEffect(() => {
    if (!autoReload) return;
    try { sessionStorage.setItem(RELOAD_KEY, "1"); } catch { /* storage unavailable */ }
    window.location.reload();
  }, [autoReload]);

  if (autoReload) return <p className="k-helper" role="status" style={{ padding: 24 }}>Updating to the latest version…</p>;
  return (
    <div className="k-main">
      <Notice tone="error" action={<button type="button" className="k-btn k-btn-outline" onClick={() => window.location.reload()}>Reload</button>}>
        {stale
          ? "KREW was updated and this screen couldn’t load. Reload to get the latest version."
          : "Something went wrong on this screen. Reload to try again, and if it keeps happening, tell an Admin."}
      </Notice>
    </div>
  );
}
