import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { CircleHelp, LogOut, X } from "lucide-react";
import { useAuth, useExtras, useRealRole, useRole } from "@/lib/auth";
import { roleLabel } from "@/lib/roles";
import { activeItem, navGroups, navItems, settingsLink } from "./navItems";

/**
 * KOVA-style sidebar: fixed on wide screens, a drawer below 1024px. Links are plain router
 * links, so the unsaved-changes guard still asks before leaving an editor; the shell closes
 * the drawer when the route changes.
 */
export function Sidebar({ open, onClose, onHelp, onSignOut, signingOut }: {
  open: boolean; onClose: () => void; onHelp: () => void; onSignOut: () => void; signingOut: boolean;
}) {
  const { profile, previewRole } = useAuth();
  const role = useRole();
  const realRole = useRealRole();
  const { pathname } = useLocation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const extras = useExtras();
  const items = navItems.filter((i) => i.show(role, extras));
  const active = activeItem(items, pathname);
  const previewing = realRole === "admin" && previewRole;
  const name = profile?.display_name?.trim() || "Account";
  const inSettings = pathname === settingsLink.to || pathname.startsWith(`${settingsLink.to}/`);
  const { icon: SettingsIcon } = settingsLink;

  // The drawer takes focus when it opens and closes on Escape.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      <div className={`k-sidebar-scrim${open ? " open" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside id="k-sidebar" className={`k-sidebar${open ? " open" : ""}`} aria-label="Main menu">
        <div className="k-sidebar-brand">
          {/* As KOVA: the white-lettered logo straight on the role colour, then the name alone. */}
          <img className="k-sidebar-logo" src="/images/krew-sidebar-logo.png" alt="Kayelen's Construction" width={216} height={62} />
          <strong className="k-sidebar-name">KREW</strong>
          <button ref={closeRef} type="button" className="k-sidebar-close" aria-label="Close menu" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className="k-sidebar-nav">
          {previewing && <span className="k-sidebar-preview">Viewing as {roleLabel[previewRole]}</span>}
          {navGroups.map((group) => {
            const groupItems = items.filter((i) => i.group === group);
            if (!groupItems.length) return null;
            return (
              <div key={group} className="k-sidebar-group" role="group" aria-labelledby={`k-nav-${group}`}>
                <span id={`k-nav-${group}`} className="k-sidebar-section">{group}</span>
                {groupItems.map(({ to, label, icon: Icon }) => (
                  <Link key={to} to={to} className={`k-sidebar-link${to === active ? " active" : ""}`}
                    aria-current={to === active ? "page" : undefined}>
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="k-sidebar-footer">
          {settingsLink.show(role) && (
            <Link to={settingsLink.to} className={`k-sidebar-link${inSettings ? " active" : ""}`}
              aria-current={inSettings ? "page" : undefined}>
              <SettingsIcon size={18} aria-hidden="true" />
              <span>{settingsLink.label}</span>
            </Link>
          )}
          <button type="button" className="k-sidebar-link" onClick={onHelp}>
            <CircleHelp size={18} aria-hidden="true" />
            <span>Help</span>
          </button>
          <div className="k-sidebar-account">
            <Link to="/profile" className="k-sidebar-account-link" aria-label={`Your profile: ${name}, ${roleLabel[realRole]}`}>
              <span className="k-sidebar-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
              <span className="k-sidebar-account-text">
                <strong>{name}</strong>
                <small>{roleLabel[realRole]}</small>
              </span>
            </Link>
            <button type="button" className="k-sidebar-signout" aria-label="Sign out" title="Sign out"
              disabled={signingOut} onClick={onSignOut}>
              <LogOut size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
