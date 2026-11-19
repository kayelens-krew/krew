import { Lockup } from "@/components/kova/Lockup";
/** Full-screen KOVA-style loading card, shown while the session and account are checked. */
export function AppLoading() {
  return (
    <main className="signin-shell">
      <div className="k-signin-card k-loading-card" role="status" aria-live="polite">
        <Lockup className="k-signin-brand" />
        <p className="k-loading-text">Loading KREW…</p>
      </div>
    </main>
  );
}
