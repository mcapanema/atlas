import { Route, Routes } from "react-router-dom";

import { useAuthStatus } from "@/api/auth";
import { AppShell } from "@/components/shell/AppShell";
import { PlaceholderPage } from "@/pages/PlaceholderPage";
import { SignInPage } from "@/pages/SignInPage";
import TeamPage from "@/pages/TeamPage";

// Signed out, the sign-in page renders in place of the app at the same URL.
export default function App() {
  // Data first: a failed background refetch keeps the last known status.
  const { data, isError } = useAuthStatus();
  if (data === undefined) {
    return isError ? (
      <main className="flex min-h-screen items-center justify-center">
        <p role="alert" className="text-destructive">
          Couldn&apos;t reach Atlas
        </p>
      </main>
    ) : null;
  }
  if (data.user === null) return <SignInPage setupRequired={data.setup_required} />;
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/teams" element={<TeamPage />} />
        <Route path="*" element={<PlaceholderPage />} />
      </Route>
    </Routes>
  );
}
