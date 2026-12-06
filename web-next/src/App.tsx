import { Route, Routes } from "react-router-dom";

import { useAuthStatus } from "@/api/auth";
import { AppShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PlaceholderPage } from "@/pages/PlaceholderPage";
import { SignInPage } from "@/pages/SignInPage";
import TeamPage from "@/pages/TeamPage";

// Signed out, the sign-in page renders in place of the app at the same URL.
export default function App() {
  // Data first: a failed background refetch keeps the last known status.
  const { data, isError, refetch } = useAuthStatus();
  if (data === undefined) {
    return isError ? (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p role="alert" className="text-destructive">
          Couldn&apos;t reach Atlas
        </p>
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </main>
    ) : (
      <main aria-busy="true" className="flex min-h-screen items-center justify-center p-4">
        <span className="sr-only">Loading Atlas</span>
        <Skeleton className="h-40 w-full max-w-sm" />
      </main>
    );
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
