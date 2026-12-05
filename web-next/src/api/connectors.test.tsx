import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, requestUrl } from "../test/fixtures";
import { useTeamSync, type SyncJob } from "./connectors";

afterEach(() => vi.restoreAllMocks());

const summary = { teams: 0, projects: 0, work_items: 4, events: 0, divergences: 0, deleted: 0 };
const job = (over: Partial<SyncJob> = {}): SyncJob => ({
  id: "j1",
  state: "succeeded",
  error: null,
  summary,
  ...over,
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const hook = renderHook(() => useTeamSync("t1", "linear"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { ...hook, invalidate };
}

describe("useTeamSync", () => {
  it("posts the team sync, then reports the outcome and refetches once", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(job({ state: "running", summary: null }), 202))
      .mockResolvedValue(jsonResponse(job()));
    const { result, invalidate } = setup();
    expect(result.current.running).toBe(false);

    act(() => result.current.start());

    await waitFor(() => expect(result.current.outcome).toEqual(summary));
    expect(result.current.running).toBe(false);
    expect(requestUrl(fetchSpy.mock.calls[0][0])).toBe("/api/connectors/linear/teams/t1/sync");
    expect(requestUrl(fetchSpy.mock.calls[1][0])).toBe("/api/connectors/linear/jobs/j1");
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
  });

  it("surfaces a failed job's error and does not refetch", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(job({ state: "failed", error: "Linear is down", summary: null })),
    );
    const { result, invalidate } = setup();
    act(() => result.current.start());
    await waitFor(() => expect(result.current.error).toBe("Linear is down"));
    expect(result.current.outcome).toBeUndefined();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("surfaces a rejected start", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ detail: "Not allowed" }, 403));
    const { result } = setup();
    act(() => result.current.start());
    await waitFor(() => expect(result.current.error).toBe("Not allowed"));
  });

  it("says the sync was interrupted when the job is gone", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(job({ state: "running", summary: null }), 202))
      .mockResolvedValue(jsonResponse({ detail: "gone" }, 404));
    const { result } = setup();
    act(() => result.current.start());
    await waitFor(() => expect(result.current.error).toMatch(/interrupted/));
    expect(result.current.running).toBe(false);
  });
});
