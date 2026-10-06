/** Full-screen KOVA-style loading card, shown while the session and account are checked. */
export function AppLoading() {
  return (
    <main className="signin-shell">
      <div className="k-signin-card k-loading-card" role="status" aria-live="polite">
        <div className="k-signin-brand" aria-label="Kayelen’s Construction Workforce System">
          <img className="k-signin-logo" src="/images/kayelens-construction-logo.png" alt="Kayelen’s Construction" />
          <div className="k-signin-lockup">
            <strong>WORKFORCE</strong>
            <span>Kayelen’s Construction Workforce System</span>
          </div>
        </div>
        <p className="k-loading-text">Loading Workforce…</p>
      </div>
    </main>
  );
}
