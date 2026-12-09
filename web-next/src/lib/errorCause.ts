import { ApiError } from "@/api/client";

/** The cause in a sentence, when it is known. */
export function errorCause(error: unknown): string {
  if (error instanceof ApiError && error.status >= 500) return "Server error.";
  if (error instanceof TypeError) return "Can't reach Atlas.";
  return "";
}
