import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CircleHelp, RefreshCw } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { HelpDialog } from "./HelpDialog";
import { useRefresh } from "@/hooks/useRefresh";
import { useAuth } from "@/lib/auth";
import { badgeCount, formatClock } from "@/lib/time";

export function Topbar() {
  const { loading, lastUpdated, failed, refresh } = useRefresh();
  const { signOut, profile } = useAuth();
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const updatedText = lastUpdated ? `Updated ${formatClock(lastUpdated)}` : "Not updated yet";

  const onSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      navigate("/sign-in", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="k-topbar">
      <Link to="/" className="k-brand" aria-label="Kayelen’s home">
        <BrandMark />
        <span>
          <span className="k-wordmark">KAYELEN’S</span>
          <span className="k-brand-subtitle">Workforce system</span>
        </span>
      </Link>

      <div className="k-topbar-actions">
        {failed && <span className="k-topbar-status" role="alert">Couldn't refresh. Showing older data.</span>}
        <button
          type="button"
          className="k-icon-btn"
          onClick={() => void refresh()}
          disabled={loading}
          title={updatedText}
          aria-label={loading ? "Refreshing…" : `Refresh. ${updatedText}`}
        >
          <RefreshCw size={20} className={loading ? "k-spin" : undefined} aria-hidden="true" />
        </button>
        <Notifications />
        <button type="button" className="k-icon-btn" aria-label="Help" title="Help" onClick={() => setHelpOpen(true)}>
          <CircleHelp size={20} aria-hidden="true" />
        </button>
        <button type="button" className="k-btn k-btn-ghost" onClick={() => void onSignOut()} disabled={signingOut}>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} role={profile?.role ?? "viewer"} />
    </header>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Wired to the notifications table on Day 4. Empty until then — never fake items.
  const unread = 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="k-icon-btn"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && <span className="k-count-badge">{badgeCount(unread)}</span>}
      </button>
      {open && (
        <div className="k-popover" role="dialog" aria-label="Notifications">
          <div className="k-popover-head">
            <strong style={{ fontSize: 15 }}>Notifications</strong>
            <button type="button" className="k-link-btn" disabled={!unread}>Mark all read</button>
          </div>
          <p className="k-helper" style={{ padding: "28px 16px", textAlign: "center", margin: 0 }}>Nothing here yet</p>
        </div>
      )}
    </div>
  );
}
