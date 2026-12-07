import { ApiError } from "@/api/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** The cause in a sentence, when it is known. */
// eslint-disable-next-line react-refresh/only-export-components -- a pure helper shared with the diagram, beside the component whose copy it is
export function errorCause(error: unknown): string {
  if (error instanceof ApiError && error.status >= 500) return "Server error.";
  if (error instanceof TypeError) return "Can't reach Atlas.";
  return "";
}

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
  return (
    <Alert variant="destructive">
      <AlertTitle>{title} couldn&apos;t load</AlertTitle>
      <AlertDescription>
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {errorCause(error)}
            {errorCause(error) && scope !== "page" ? " " : ""}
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
