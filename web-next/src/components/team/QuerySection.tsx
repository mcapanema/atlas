import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { SectionError } from "@/components/team/SectionError";
import { Skeleton } from "@/components/ui/skeleton";

/** One section on one query: its own skeleton, its own error with retry (never blanks its siblings). */
export function QuerySection<T>({
  title,
  query,
  children,
}: {
  title: string;
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.isError) {
    return <SectionError title={title} error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.data === undefined) return <Skeleton className="h-24 w-full" />;
  return children(query.data);
}
