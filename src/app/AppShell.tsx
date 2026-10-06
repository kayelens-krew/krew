import { Outlet } from "react-router-dom";
import { Notice } from "@/components/kova/Notice";
import { useAuth } from "@/lib/auth";
import { roleLabel } from "@/lib/roles";
import { Topbar } from "./Topbar";

export function AppShell() {
  const { profile, previewRole, setPreviewRole } = useAuth();
  const previewing = profile?.role === "admin" && previewRole;
  return (
    <>
      <Topbar />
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
    </>
  );
}
