import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { ApiError, apiFetch } from "./client";

// Copied from web/src/api/connectors.ts, trimmed to the single-team sync.

/** The issue trackers Atlas syncs from. */
export type Tracker = "linear" | "jira";

export interface SyncSummary {
  teams: number;
  projects: number;
  work_items: number;
  events: number;
  divergences: number;
  deleted: number;
}

export interface SyncJob {
  id: string;
  state: "running" | "succeeded" | "failed";
  error: string | null;
  summary: SyncSummary | null;
}

export interface SyncAction {
  start: () => void;
  /** The start request is in flight or its job is still running. */
  running: boolean;
  outcome: SyncSummary | undefined;
  error: string | undefined;
}

const INTERRUPTED = "Sync was interrupted: Atlas restarted before it finished. Run it again.";

// A 404 means the job is gone (restart): retrying cannot bring it back.
function retryPoll(count: number, error: Error): boolean {
  return !(error instanceof ApiError && error.status === 404) && count < 3;
}

function pollErrorMessage(error: Error | null): string | undefined {
  if (error instanceof ApiError && error.status === 404) return INTERRUPTED;
  return error?.message;
}

function useOncePerJob(succeeded: boolean, jobId: string | undefined, run: () => unknown) {
  const handled = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (succeeded && jobId !== handled.current) {
      handled.current = jobId;
      void run();
    }
  }, [succeeded, jobId, run]);
}

/** Syncs one team: starts the job (202 at once), polls it until it leaves "running", then refetches what is on screen. */
export function useTeamSync(teamId: string, tracker: Tracker): SyncAction {
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: () =>
      apiFetch<SyncJob>(`/api/connectors/${tracker}/teams/${teamId}/sync`, { method: "POST" }),
  });
  const jobId = start.data?.id;
  const poll = useQuery({
    queryKey: ["sync-job", jobId],
    queryFn: () => apiFetch<SyncJob>(`/api/connectors/${tracker}/jobs/${jobId}`),
    enabled: jobId !== undefined,
    // Stop on an error too: data still holds the last "running" poll.
    refetchInterval: (query) =>
      query.state.status !== "error" && query.state.data?.state === "running" ? 1000 : false,
    retry: retryPoll,
  });
  const job = poll.data ?? start.data;

  // Any of the team's numbers may have moved: refetch whatever is on screen.
  useOncePerJob(job?.state === "succeeded", jobId, () => queryClient.invalidateQueries());
  return { start: () => start.mutate(), ...syncView(job, start, poll.error) };
}

function syncView(
  job: SyncJob | undefined,
  start: { isPending: boolean; error: Error | null },
  pollError: Error | null,
): Omit<SyncAction, "start"> {
  return {
    running: start.isPending || (job?.state === "running" && !pollError),
    outcome: job?.state === "succeeded" ? (job.summary ?? undefined) : undefined,
    error: start.error?.message ?? job?.error ?? pollErrorMessage(pollError),
  };
}
