import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { AppShell } from "@/app/AppShell";
import { NotFound } from "@/app/NotFound";
import { RequireAuth } from "@/app/RequireAuth";
import { SignInPage } from "@/features/auth/SignInPage";
import { HomePage } from "@/features/home/HomePage";
import { StyleGuidePage } from "@/features/styleguide/StyleGuidePage";
import { WorkersPage } from "@/features/workers/WorkersPage";
import { WorkerEditorPage } from "@/features/workers/WorkerEditor";
import { WorkerProfilePage } from "@/features/workers/WorkerProfile";
import { AvailabilityPage } from "@/features/workers/AvailabilityPage";
import { ParsePage } from "@/features/parser/ParsePage";
import { FindWorkersRoute } from "@/features/operations/FindWorkersRoute";
import { ApplicationsPage } from "@/features/operations/ApplicationsPage";
import { ApplicationDetailPage } from "@/features/operations/ApplicationDetail";
import { ApplicationEditorPage, ApplicationParsePage } from "@/features/operations/ApplicationEditor";
import { ProjectsPage } from "@/features/operations/ProjectsPage";
import { ProjectDetailPage } from "@/features/operations/ProjectDetail";
import { ProjectEditorPage } from "@/features/operations/ProjectEditor";
import { AssignmentsPage } from "@/features/operations/AssignmentsPage";
import { ShortlistPage } from "@/features/operations/ShortlistView";
import { AccessPage } from "@/features/access/AccessPage";
import { ProfilePage } from "@/features/access/ProfilePage";
import { ReportsPage } from "@/features/reports/ReportsPage";
import { SkillsPage } from "@/features/skills/SkillsPage";
import { RefreshProvider } from "@/hooks/useRefresh";
import { AuthProvider } from "@/lib/auth";

// Data router so useBlocker (unsaved-change protection) works.
const router = createBrowserRouter([
  { path: "/sign-in", element: <SignInPage /> },
  {
    element: <RequireAuth><AppShell /></RequireAuth>,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/workers", element: <WorkersPage /> },
      { path: "/workers/new", element: <WorkerEditorPage /> },
      { path: "/workers/parse", element: <ParsePage /> },
      { path: "/find", element: <FindWorkersRoute /> },
      { path: "/applications", element: <ApplicationsPage /> },
      { path: "/applications/new", element: <ApplicationEditorPage /> },
      { path: "/applications/parse", element: <ApplicationParsePage /> },
      { path: "/applications/:id", element: <ApplicationDetailPage /> },
      { path: "/applications/:id/edit", element: <ApplicationEditorPage /> },
      { path: "/projects", element: <ProjectsPage /> },
      { path: "/projects/new", element: <ProjectEditorPage /> },
      { path: "/projects/:id", element: <ProjectDetailPage /> },
      { path: "/projects/:id/edit", element: <ProjectEditorPage /> },
      { path: "/assignments", element: <AssignmentsPage /> },
      { path: "/shortlists/:id", element: <ShortlistPage /> },
      { path: "/reports", element: <ReportsPage /> },
      { path: "/access", element: <AccessPage /> },
      { path: "/skills", element: <SkillsPage /> },
      { path: "/profile", element: <ProfilePage /> },
      { path: "/availability", element: <AvailabilityPage /> },
      { path: "/workers/:id", element: <WorkerProfilePage /> },
      { path: "/workers/:id/edit", element: <WorkerEditorPage /> },
      { path: "/style-guide", element: <StyleGuidePage /> },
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
