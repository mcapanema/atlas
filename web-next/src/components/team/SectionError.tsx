import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { errorCause } from "@/lib/errorCause";

/** One section's failed query: says which section, and retries just that one. */
export function SectionError({
  title,
  onRetry,
  error,
  scope = "section",
}: {
  title: string;
  onRetry: () => void;
  error?: unknown;
  /** "page": the whole page failed, so there is no rest to reassure about. */
  scope?: "section" | "page";
}) {
  const cause = errorCause(error);
  return (
    <Alert variant="destructive">
      <AlertTitle>{title} couldn&apos;t load</AlertTitle>
      <AlertDescription>
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {cause}
            {cause && scope !== "page" ? " " : ""}
            {scope === "page" ? "" : "The rest of the page is unaffected."}
          </span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
