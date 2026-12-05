import { useAuthStatus } from "@/api/auth";
import { SignInPage } from "@/pages/SignInPage";
import { cn } from "@/lib/utils";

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
    <main className="flex min-h-screen items-center justify-center">
      <h1 className={cn("text-2xl", "font-semibold tracking-tight")}>Atlas</h1>
    </main>
  );
}
