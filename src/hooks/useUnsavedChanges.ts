import { useEffect } from "react";
import { useBlocker } from "react-router-dom";

/**
 * Protects dirty drafts.
 * - Browser refresh/close: native beforeunload warning.
 * - In-app navigation: returns a router blocker. Render a confirmation dialog
 *   (shadcn AlertDialog: "Keep editing" left, red "Leave without saving" right)
 *   when blocker.state === "blocked", then call blocker.proceed() or blocker.reset().
 */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  return useBlocker(({ currentLocation, nextLocation }) =>
    dirty && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search,
  );
}
