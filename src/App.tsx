import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { AppShell } from "@/app/AppShell";
import { NotBuilt } from "@/app/NotBuilt";
import { HomePage } from "@/features/home/HomePage";
import { StyleGuidePage } from "@/features/styleguide/StyleGuidePage";
import { RefreshProvider } from "@/hooks/useRefresh";

// Data router so useBlocker (unsaved-change protection) works.
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/style-guide", element: <StyleGuidePage /> },
      { path: "*", element: <NotBuilt /> },
    ],
  },
]);

export default function App() {
  return (
    <RefreshProvider>
      <RouterProvider router={router} />
    </RefreshProvider>
  );
}
