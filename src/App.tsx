import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { AppShell } from "@/app/AppShell";
import { NotBuilt } from "@/app/NotBuilt";
import { RequireAuth } from "@/app/RequireAuth";
import { SignInPage } from "@/features/auth/SignInPage";
import { HomePage } from "@/features/home/HomePage";
import { StyleGuidePage } from "@/features/styleguide/StyleGuidePage";
import { WorkersPage } from "@/features/workers/WorkersPage";
import { WorkerEditorPage } from "@/features/workers/WorkerEditor";
import { WorkerProfilePage } from "@/features/workers/WorkerProfile";
import { AvailabilityPage } from "@/features/workers/AvailabilityPage";
import { FindWorkersPage } from "@/features/matching/FindWorkersPage";
import { ParsePage } from "@/features/parser/ParsePage";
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
      { path: "/find", element: <FindWorkersPage /> },
      { path: "/availability", element: <AvailabilityPage /> },
      { path: "/workers/:id", element: <WorkerProfilePage /> },
      { path: "/workers/:id/edit", element: <WorkerEditorPage /> },
      { path: "/style-guide", element: <StyleGuidePage /> },
      { path: "*", element: <NotBuilt /> },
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
