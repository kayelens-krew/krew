import { Outlet } from "react-router-dom";
import { Topbar } from "./Topbar";

export function AppShell() {
  return (
    <>
      <Topbar />
      <main className="k-main" id="main">
        <Outlet />
      </main>
      <footer className="k-footer">
        <span>Kayelen’s</span>
        <span>Kayelen’s Construction Workforce System</span>
      </footer>
    </>
  );
}
