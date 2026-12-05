import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useForecast } from "./forecasts";
import {
  scopeParam,
  useAgingWip,
  useBugMetrics,
  useDeliveryHealth,
  useDora,
  useFlowHistory,
  useFlowMetrics,
  useLeadTimeDistribution,
  useStateTimes,
} from "./metrics";
import { useForecastAccuracy, useMetricSnapshots } from "./snapshots";

afterEach(() => {
  vi.unstubAllGlobals();
});

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function stubFetch() {
  const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const team = { teamId: "t1" };
const cases: Array<[string, () => unknown, string]> = [
  ["useFlowMetrics", () => useFlowMetrics(team), "/api/metrics?"],
  ["useFlowHistory", () => useFlowHistory(team), "/api/metrics/history?"],
  [
    "useLeadTimeDistribution",
    () => useLeadTimeDistribution(team),
    "/api/metrics/lead-time-distribution?",
  ],
  ["useAgingWip", () => useAgingWip(team), "/api/metrics/aging-wip?"],
  ["useStateTimes", () => useStateTimes(team), "/api/metrics/state-times?"],
  ["useDeliveryHealth", () => useDeliveryHealth(team), "/api/metrics/health?"],
  ["useDora", () => useDora("t1"), "/api/metrics/dora?"],
  ["useBugMetrics", () => useBugMetrics("t1"), "/api/metrics/bugs?"],
  ["useMetricSnapshots", () => useMetricSnapshots(team), "/api/metrics/snapshots?"],
  ["useForecastAccuracy", () => useForecastAccuracy(team), "/api/forecasts/accuracy?"],
  [
    "useForecast",
    () => useForecast(team, { targetDate: "2026-12-20", remaining: 4 }),
    "/api/forecasts?",
  ],
];

describe("metrics and forecast hooks", () => {
  it.each(cases)("%s requests its endpoint for a team", async (_name, run, path) => {
    const fetchMock = stubFetch();
    const { result } = renderHook(() => run() as { isSuccess: boolean }, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain(path);
    expect(url).toContain("team_id=t1");
  });

  it("forecast forwards target date and remaining", async () => {
    const fetchMock = stubFetch();
    const { result } = renderHook(
      () => useForecast(team, { targetDate: "2026-12-20", remaining: 4 }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("target_date=2026-12-20");
    expect(url).toContain("remaining=4");
  });

  it("does not fetch without a scope", () => {
    const fetchMock = stubFetch();
    renderHook(() => useFlowMetrics({}), { wrapper });
    renderHook(() => useDora(undefined), { wrapper });
    renderHook(() => useBugMetrics(undefined), { wrapper });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("scopeParam prefers the team, then the project", () => {
    expect(scopeParam({ teamId: "t", projectId: "p" })).toBe("team_id=t");
    expect(scopeParam({ projectId: "p" })).toBe("project_id=p");
    expect(scopeParam({})).toBeNull();
  });
});
