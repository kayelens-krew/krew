/**
 * The KREW lockup, as in KOVA: the Kayelen's Construction logo, then the product
 * wordmark with its full name underneath. One component so every screen matches.
 * `lg` for the signed-out cards, `sm` for the top bar and sidebar.
 */
export function Lockup({ size = "lg", className = "" }: { size?: "lg" | "sm"; className?: string }) {
  return (
    <div className={`k-lockup k-lockup-${size} ${className}`} aria-label="KREW — Kayelen’s Records & Employee Workspace" role="img">
      <img className="k-lockup-logo" src="/images/kayelens-construction-logo.png" alt="" />
      <span className="k-lockup-text" aria-hidden="true">
        <strong>KREW</strong>
        <span>Kayelen’s Records &amp; Employee Workspace</span>
      </span>
    </div>
  );
}
