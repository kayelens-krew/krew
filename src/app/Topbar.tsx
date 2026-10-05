import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CircleHelp, RefreshCw } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { useRefresh } from "@/hooks/useRefresh";
import { badgeCount, formatClock } from "@/lib/time";
import { supabase } from "@/lib/supabase";

export function Topbar() {
  const { loading, lastUpdated, failed, refresh } = useRefresh();
  const updatedText = lastUpdated ? `Updated ${formatClock(lastUpdated)}` : "Not updated yet";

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
        <Link to="/help" className="k-icon-btn" aria-label="Help" title="Help">
          <CircleHelp size={20} aria-hidden="true" />
        </Link>
        <button type="button" className="k-btn k-btn-ghost" onClick={() => void supabase?.auth.signOut()}>
          Sign out
        </button>
      </div>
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
