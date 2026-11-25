import type { ComponentType } from "react";
import { createBrowserRouter, Navigate, RouterProvider, useLocation } from "react-router-dom";
import { AppLoading } from "@/app/AppLoading";
import { AppShell } from "@/app/AppShell";
import { NotFound } from "@/app/NotFound";
import { RequireAuth } from "@/app/RequireAuth";
import { clearUpdateReload, RouteError } from "@/app/RouteError";
import { ForgotPasswordPage, ResetPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { JoinPage } from "@/features/auth/JoinPage";
import { SignInPage } from "@/features/auth/SignInPage";
import { HomePage } from "@/features/home/HomePage";
import { RefreshProvider } from "@/hooks/useRefresh";
import { AuthProvider } from "@/lib/auth";

/**
 * Loads a screen's code the first time it's opened, so phones only download Sign-in,
 * the shell and Home up front. While it loads, the current screen stays visible
 * (the router waits), so there's no blank flash between screens.
 */
function screen<M>(load: () => Promise<M>, pick: (m: M) => ComponentType) {
  return {
    lazy: async () => {
      const Component = pick(await load());
      clearUpdateReload();
      return { Component };
    },
  };
}

/** Sends an old address to its new one, keeping ?q= and ?open=. */
function Moved({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={{ pathname: to, search }} replace />;
}

const workers = () => import("@/features/workers/WorkersPage");
const workerEditor = () => import("@/features/workers/WorkerEditor");
const workerProfile = () => import("@/features/workers/WorkerProfile");
const applicationEditor = () => import("@/features/operations/ApplicationEditor");
const projectEditor = () => import("@/features/operations/ProjectEditor");

// Data router so useBlocker (unsaved-change protection) works.
const router = createBrowserRouter([
  { path: "/sign-in", element: <SignInPage /> },
  { path: "/join", element: <JoinPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  // Public: workers apply through a link staff posted. No sign-in.
  { path: "/apply/:token", ...screen(() => import("@/features/apply/ApplyPage"), (m) => m.ApplyPage) },
  {
    element: <RequireAuth><AppShell /></RequireAuth>,
    // Shown only if the very first screen opened is one that loads on demand.
    hydrateFallbackElement: <AppLoading />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/workers", ...screen(workers, (m) => m.WorkersPage) },
      { path: "/workers/new", ...screen(workerEditor, (m) => m.WorkerEditorPage) },
      { path: "/workers/import", ...screen(() => import("@/features/workers/ImportWorkersPage"), (m) => m.ImportWorkersPage) },
      { path: "/workers/parse", ...screen(() => import("@/features/parser/ParsePage"), (m) => m.ParsePage) },
      { path: "/workers/find", ...screen(() => import("@/features/operations/FindWorkersRoute"), (m) => m.FindWorkersRoute) },
      { path: "/find", element: <Moved to="/workers/find" /> },
      { path: "/applications", ...screen(() => import("@/features/operations/ApplicationsPage"), (m) => m.ApplicationsPage) },
      { path: "/applications/new", ...screen(applicationEditor, (m) => m.ApplicationEditorPage) },
      { path: "/applications/links", ...screen(() => import("@/features/apply/ApplyLinks"), (m) => m.ApplyLinksPage) },
      { path: "/applications/parse", ...screen(applicationEditor, (m) => m.ApplicationParsePage) },
      { path: "/applications/:id", ...screen(() => import("@/features/operations/ApplicationDetail"), (m) => m.ApplicationDetailPage) },
      { path: "/applications/:id/edit", ...screen(applicationEditor, (m) => m.ApplicationEditorPage) },
      { path: "/projects", ...screen(() => import("@/features/operations/ProjectsPage"), (m) => m.ProjectsPage) },
      { path: "/projects/new", ...screen(projectEditor, (m) => m.ProjectEditorPage) },
      { path: "/projects/:id", ...screen(() => import("@/features/operations/ProjectDetail"), (m) => m.ProjectDetailPage) },
      { path: "/projects/:id/edit", ...screen(projectEditor, (m) => m.ProjectEditorPage) },
      { path: "/assignments", ...screen(() => import("@/features/operations/AssignmentsPage"), (m) => m.AssignmentsPage) },
      { path: "/shortlists/:id", ...screen(() => import("@/features/operations/ShortlistView"), (m) => m.ShortlistPage) },
      { path: "/reports", ...screen(() => import("@/features/reports/ReportsPage"), (m) => m.ReportsPage) },
      { path: "/settings", element: <Navigate to="/settings/access" replace /> },
      { path: "/settings/access", ...screen(() => import("@/features/access/AccessPage"), (m) => m.AccessPage) },
      { path: "/settings/skills", ...screen(() => import("@/features/skills/SkillsPage"), (m) => m.SkillsPage) },
      // The old addresses, from bookmarks and older notifications.
      { path: "/access", element: <Moved to="/settings/access" /> },
      { path: "/skills", element: <Moved to="/settings/skills" /> },
      { path: "/profile", ...screen(() => import("@/features/access/ProfilePage"), (m) => m.ProfilePage) },
      { path: "/workers/availability", ...screen(() => import("@/features/workers/AvailabilityPage"), (m) => m.AvailabilityPage) },
      { path: "/availability", element: <Moved to="/workers/availability" /> },
      { path: "/workers/:id", ...screen(workerProfile, (m) => m.WorkerProfilePage) },
      { path: "/workers/:id/edit", ...screen(workerEditor, (m) => m.WorkerEditorPage) },
      { path: "/style-guide", ...screen(() => import("@/features/styleguide/StyleGuidePage"), (m) => m.StyleGuidePage) },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return (
    <AuthProvider>
      <RefreshProvider>
        <RouterProvider router={router} />
      </RefreshProvider>
    </AuthProvider>
  );
}
