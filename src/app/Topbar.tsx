import { Lockup } from "@/components/kova/Lockup";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Menu, RefreshCw } from "lucide-react";
import { useRefresh } from "@/hooks/useRefresh";
import { useScreenData } from "@/hooks/useScreenData";
import { useAuth } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import { badgeCount, formatClock, relativeTime } from "@/lib/time";
import { loadNotifications, markRead, notificationHref, type NotificationItem } from "@/features/notifications/api";

const todayText = () => new Intl.DateTimeFormat("en-US", {
  weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila",
}).format(new Date());

/** Slim KOVA-style header. Help, the account and Sign out live in the sidebar. */
export function Topbar({ menuOpen, onMenu, menuRef }: {
  menuOpen: boolean; onMenu: () => void; menuRef: RefObject<HTMLButtonElement>;
}) {
  const { loading, lastUpdated, failed, refresh } = useRefresh();
  const updatedText = lastUpdated ? `Updated ${formatClock(lastUpdated)}` : "Not updated yet";

  return (
    <header className="k-topbar">
      <button ref={menuRef} type="button" className="k-icon-btn k-topbar-menu" aria-label="Open menu"
        aria-expanded={menuOpen} aria-controls="k-sidebar" onClick={onMenu}>
        <Menu size={20} aria-hidden="true" />
      </button>
      <Link to="/" className="k-topbar-brand" aria-label="KREW home">
        <Lockup size="sm" />
      </Link>
      <span className="k-topbar-date">{todayText()}</span>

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
          <RefreshCw size={18} className={loading ? "k-spin" : undefined} aria-hidden="true" />
        </button>
        <Notifications />
      </div>
    </header>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // Loads with the screen, on tab return and on Refresh, like other data, and live (below).
  const { data, reload, setData } = useScreenData(loadNotifications, []);
  const unread = data?.unread ?? 0;
  const userId = useAuth().session?.user.id;

  // Live: a new notification (or one read in another tab) reloads only the bell. Short
  // debounce so a burst of rows loads once. If Realtime is down, the reloads above still apply.
  useEffect(() => {
    const db = supabase;
    if (!db || !userId) return;
    let timer: number | undefined;
    const reloadSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadNotifications().then(setData, () => undefined), 300);
    };
    // INSERT and UPDATE only: Realtime can't filter DELETE events or apply RLS to them.
    const filter = `recipient_id=eq.${userId}`;
    const channel = db.channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter }, reloadSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter }, reloadSoon)
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void db.removeChannel(channel);
    };
  }, [userId, setData]);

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
