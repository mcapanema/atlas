import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TeamChartSections } from "./TeamChartSections";

const ready = { data: { states: [] }, isError: false };
vi.mock("@/api/metrics", () => ({
  useBugMetrics: () => ready,
  useFlowHistory: () => ready,
  useLeadTimeDistribution: () => ready,
  useStateTimes: () => ready,
}));
vi.mock("@/api/snapshots", () => ({ useMetricSnapshots: () => ready }));
vi.mock("@/components/team/FlowCharts", () => ({
  FlowCharts: () => <h3>Cumulative flow</h3>,
}));
vi.mock("@/components/team/LeadTimeCharts", () => ({ LeadTimeCharts: () => null }));
vi.mock("@/components/team/BugsSection", () => ({ BugsSection: () => null }));
vi.mock("@/components/team/StateTimeSection", () => ({ StateTimeSection: () => null }));

const renderIt = (width: number) => {
  window.innerWidth = width;
  render(
    <TeamChartSections
      scope={{ teamId: "t1" }}
      view={{ windowDays: 90 }}
      order={[]}
      today={new Date("2026-12-07")}
    />,
  );
};

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe("TeamChartSections", () => {
  it("phone folds the evidence under its heading", () => {
    renderIt(390);
    const heading = screen.getByRole("heading", { level: 2, name: "Evidence" });
    const details = screen.getByText("Show the evidence charts").closest("details");
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    // inline-flex would drop the native disclosure triangle.
    expect(details?.querySelector("summary")?.className).not.toContain("inline-flex");
    expect(within(details as HTMLElement).getByText("Cumulative flow")).toBeTruthy();
    expect(details?.contains(heading)).toBe(false);
  });

  it("phone opens the fold when the Evidence link is followed", () => {
    renderIt(390);
    const details = screen.getByText("Show the evidence charts").closest("details");
    act(() => {
      window.location.hash = "#evidence";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(details?.open).toBe(true);
    window.location.hash = "";
  });

  it("desktop shows the evidence open", () => {
    renderIt(1440);
    expect(screen.queryByText("Show the evidence charts")).toBeNull();
    expect(screen.getByText("Cumulative flow")).toBeTruthy();
  });
});
