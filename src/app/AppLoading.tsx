/** Full-screen KOVA-style loading card, shown while the session and account are checked. */
export function AppLoading() {
  return (
    <main className="signin-shell">
      <div className="k-signin-card k-loading-card" role="status" aria-live="polite">
        <div className="k-signin-brand" aria-label="KREW — Kayelen’s Records & Employee Workspace">
          <img className="k-signin-logo" src="/images/kayelens-construction-logo.png" alt="Kayelen’s Construction" />
          <div className="k-signin-lockup">
            <strong>KREW</strong>
            <span>Kayelen’s Records &amp; Employee Workspace</span>
          </div>
        </div>
        <p className="k-loading-text">Loading KREW…</p>
      </div>
    </main>
  );
}
