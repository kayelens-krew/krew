import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Notice } from "@/components/kova/Notice";
import { useAuth, useRole } from "@/lib/auth";
import { roleLabel } from "@/lib/roles";
import { HelpDialog } from "./HelpDialog";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell() {
  const { profile, previewRole, setPreviewRole, signOut } = useAuth();
  const role = useRole();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const previewing = profile?.role === "admin" && previewRole;
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);

  // Escape, the close button or the scrim: back to the button that opened the drawer.
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    requestAnimationFrame(() => menuRef.current?.focus());
  }, []);
  // A new screen closes the drawer.
  useEffect(() => { setMenuOpen(false); }, [pathname]);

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
    // data-role tints the sidebar and banner per role, as in KOVA; View as uses the previewed role.
    <div className="k-app" data-role={role}>
      <Sidebar open={menuOpen} onClose={closeMenu} signingOut={signingOut}
        onHelp={() => { setMenuOpen(false); setHelpOpen(true); }} onSignOut={() => void onSignOut()} />
      <Topbar menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} menuRef={menuRef} />
      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} role={role} />
      <main className="k-main" id="main">
        {previewing && (
          <div className="k-print-hide" style={{ marginBottom: 20 }}>
            <Notice tone="info" action={<button type="button" className="k-btn k-btn-outline" onClick={() => setPreviewRole(null)}>Return to Admin</button>}>
              Viewing as {roleLabel[previewRole]} — actions are attributed to you.
            </Notice>
          </div>
        )}
        <Outlet />
      </main>
      <footer className="k-footer">
        <span>Kayelen’s</span>
        <span>Kayelen’s Construction Workforce System</span>
      </footer>
    </div>
  );
}
