import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CircleHelp, RefreshCw } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { HelpDialog } from "./HelpDialog";
import { useRefresh } from "@/hooks/useRefresh";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth, useRole } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { badgeCount, formatClock, relativeTime } from "@/lib/time";
import { loadNotifications, markRead, notificationHref, type NotificationItem } from "@/features/notifications/api";

export function Topbar() {
  const { loading, lastUpdated, failed, refresh } = useRefresh();
  const { signOut } = useAuth();
  const role = useRole();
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
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} role={role} />
    </header>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // Loads with the screen, on tab return and on Refresh, like other data.
  const { data, reload, setData } = useScreenData(loadNotifications, []);
  const unread = data?.unread ?? 0;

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

  const openItem = async (n: NotificationItem) => {
    setOpen(false);
    if (!n.read_at && data) {
      setData({ unread: Math.max(0, data.unread - 1), items: data.items.map((i) => i.id === n.id ? { ...i, read_at: new Date().toISOString() } : i) });
      markRead([n.id]).catch(() => undefined);
    }
    navigate(notificationHref(n));
  };

  const markAll = async () => {
    setError(null);
    try {
      await markRead(null);
      await reload();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="k-icon-btn"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => { setOpen((o) => !o); if (!open) void reload(); }}
      >
        <Bell size={20} aria-hidden="true" />
        {unread > 0 && <span className="k-count-badge">{badgeCount(unread)}</span>}
      </button>
      {open && (
        <div className="k-popover" role="dialog" aria-label="Notifications">
          <div className="k-popover-head">
            <strong style={{ fontSize: 15 }}>Notifications</strong>
            <button type="button" className="k-link-btn" disabled={!unread} onClick={() => void markAll()}>Mark all read</button>
          </div>
          {error && <p className="k-field-error" role="alert" style={{ padding: "8px 16px", margin: 0 }}>{error}</p>}
          {!data?.items.length ? (
            <p className="k-helper" style={{ padding: "28px 16px", textAlign: "center", margin: 0 }}>Nothing here yet</p>
          ) : (
            <ul className="k-notes">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button type="button" className="k-note" data-unread={!n.read_at} onClick={() => void openItem(n)}>
                    <span>{n.summary}{n.actor_name ? ` · ${n.actor_name}` : ""}</span>
                    <time dateTime={n.created_at}>{relativeTime(new Date(n.created_at))}{!n.read_at && <span className="sr-only"> (unread)</span>}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
