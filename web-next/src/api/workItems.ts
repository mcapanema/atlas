import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "./client";
import type { MetricsScope } from "./metrics";

/** Distinct states present in a scope: the exclude-states options and the workflow order. */
export function useWorkItemStates(scope: MetricsScope = {}) {
  const params = new URLSearchParams();
  if (scope.teamId) params.set("team_id", scope.teamId);
  else if (scope.projectId) params.set("project_id", scope.projectId);
  const query = params.toString();
  return useQuery({
    queryKey: ["work-items", "states", scope],
    queryFn: () => apiFetch<string[]>(`/api/work-items/states${query ? `?${query}` : ""}`),
  });
}
