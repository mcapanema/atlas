import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { FlowHistory } from "@/api/metrics";
import type { MetricSnapshot } from "@/api/snapshots";
import { FlowCharts } from "./FlowCharts";
import { LeadTimeCharts } from "./LeadTimeCharts";

const days = Array.from({ length: 6 }, (_, i) => ({
  day: `2026-11-${String(5 + i).padStart(2, "0")}`,
  todo: 20 - i,
  in_progress: 3,
  done: 100 + i,
}));

const history = (buckets: FlowHistory["buckets"]): FlowHistory => ({
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-11-10T00:00:00Z",
  days,
  buckets,
  bucket_days: 1,
  data_as_of: null,
});

const bucket = (i: number) => ({
  start: `2026-11-0${i}T00:00:00Z`,
  end: `2026-11-0${i + 1}T00:00:00Z`,
  completed: i,
});

describe("FlowCharts", () => {
  it("groups the charts under a Flow over time heading, throughput and WIP side by side", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    expect(screen.getByRole("heading", { level: 3, name: "Flow over time" })).toBeVisible();
    const cfd = screen.getByRole("img", { name: "Cumulative flow (90d)" });
    const pair = screen.getByRole("img", { name: "Daily throughput (90d)" }).closest(".grid");
    expect(pair).toHaveClass("gap-6", "lg:grid-cols-2");
    expect(pair).toContainElement(screen.getByRole("img", { name: "WIP over time (90d)" }));
    expect(pair).not.toContainElement(cfd);
    expect(screen.getByRole("heading", { level: 4, name: "Cumulative flow" })).toBeVisible();
  });

  it("shows each card's first help sentence as visible text", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    expect(screen.getByText("Work items completed on each day of the window.")).toBeVisible();
    expect(screen.getByText("Items in progress at the end of each day.")).toBeVisible();
  });

  it("throughput and wip share the x domain", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    const throughput = screen.getByRole("img", { name: "Daily throughput (90d)" });
    const wip = screen.getByRole("img", { name: "WIP over time (90d)" });
    const cfd = screen.getByRole("img", { name: "Cumulative flow (90d)" });
    expect(throughput.dataset.xDomain).toBeTruthy();
    expect(throughput.dataset.xDomain).toBe(wip.dataset.xDomain);
    expect(cfd.dataset.xDomain).toBe(wip.dataset.xDomain);
  });

  it("toggles each state on its own, all on at first, keeping the last one on", () => {
    render(<FlowCharts history={history([])} chartLabel="90d" />);
    const chip = (name: string) => screen.getByRole("button", { name });
    for (const name of ["To do", "In progress", "Done"]) {
      expect(chip(name)).toHaveAttribute("aria-pressed", "true");
    }
    fireEvent.click(chip("To do"));
    expect(chip("To do")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip("Done"));
    expect(chip("In progress")).toBeDisabled();
    fireEvent.click(chip("To do"));
    expect(chip("To do")).toHaveAttribute("aria-pressed", "true");
    expect(chip("In progress")).toBeEnabled();
  });

  it("draws WIP as straight segments: a count between days is not a curve", () => {
    const { container } = render(<FlowCharts history={history([])} chartLabel="90d" />);
    const path = container.querySelector(".recharts-line-curve")?.getAttribute("d") ?? "";
    expect(path).toMatch(/^M/);
    expect(path).not.toMatch(/C/);
  });

  it("outlines a partial bar", () => {
    const weekly = {
      ...history([
        { start: "2026-11-06T00:00:00Z", end: "2026-11-08T00:00:00Z", completed: 7 },
        { start: "2026-11-08T00:00:00Z", end: "2026-11-15T00:00:00Z", completed: 3 },
      ]),
      bucket_days: 7,
    };
    const { container } = render(<FlowCharts history={weekly} chartLabel="90d" />);
    const bar = container.querySelector(".recharts-bar-rectangle path");
    expect(bar).toHaveAttribute("fill-opacity", "0.25");
    expect(bar).toHaveAttribute("stroke-dasharray", "3 2");
    expect(bar?.getAttribute("stroke")).toBe(bar?.getAttribute("fill"));
  });

  it("fades a short oldest bucket and names its length on the axis", () => {
    const weekly = {
      ...history([
        { start: "2026-11-06T00:00:00Z", end: "2026-11-08T00:00:00Z", completed: 7 },
        { start: "2026-11-08T00:00:00Z", end: "2026-11-15T00:00:00Z", completed: 3 },
      ]),
      bucket_days: 7,
    };
    const { container } = render(<FlowCharts history={weekly} chartLabel="90d" />);
    const bars = [...container.querySelectorAll(".recharts-bar-rectangle path")];
    expect(bars.map((b) => b.getAttribute("fill-opacity"))).toEqual(["0.25", "1"]);
    expect(within(container).getAllByText("8 Nov (2d)").length).toBeGreaterThan(0);
  });

  it("gives screen readers the throughput values as a table, not only a picture", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    const table = screen.getByRole("table", { name: "Daily throughput (90d)" });
    expect(table.parentElement).toHaveClass("sr-only");
    const rows = within(table).getAllByRole("row");
    expect(rows[0]).toHaveTextContent("Completed");
    expect(rows[1]).toHaveTextContent("5");
    expect(rows[2]).toHaveTextContent("6");
  });

  it("draws throughput on one band per bucket, not a time scale", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    expect(screen.getByRole("img", { name: "Daily throughput (90d)" }).dataset.xKind).toBe(
      "category",
    );
    expect(screen.getByRole("img", { name: "WIP over time (90d)" }).dataset.xKind).toBe("time");
  });

  it("titles each chart's y axis", () => {
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    expect(screen.getByText("Items in progress")).toBeInTheDocument();
    expect(screen.getAllByText("Items")).toHaveLength(2);
  });

  it("draws no throughput chart for a single bucket", () => {
    render(<FlowCharts history={history([bucket(5)])} chartLabel="90d" />);
    expect(screen.queryByRole("img", { name: /throughput/i })).not.toBeInTheDocument();
  });

  it("lets WIP take the full row when throughput is not drawn", () => {
    const { unmount } = render(<FlowCharts history={history([bucket(5)])} chartLabel="90d" />);
    expect(screen.getByRole("region", { name: /WIP over time/ })).toHaveClass("lg:col-span-2");
    unmount();
    render(<FlowCharts history={history([bucket(5), bucket(6)])} chartLabel="90d" />);
    expect(screen.getByRole("region", { name: /WIP over time/ })).not.toHaveClass("lg:col-span-2");
  });

  it("says so when the window has no daily history", () => {
    render(<FlowCharts history={{ ...history([]), days: [] }} chartLabel="90d" />);
    expect(screen.getAllByText("No daily history in this window.")).toHaveLength(2);
  });

  it("titles weekly throughput by its bucket", () => {
    render(
      <FlowCharts
        history={{ ...history([bucket(5), bucket(6)]), bucket_days: 7 }}
        chartLabel="90d"
      />,
    );
    expect(screen.getByRole("img", { name: "Weekly throughput (90d)" })).toBeInTheDocument();
  });
});

const dist = (p50: number | null, p85: number | null, count = 2) => ({
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  bins: [0, 1, 2, 3].map((d) => ({ start_days: d, end_days: d + 1, count })),
  p50_seconds: p50 === null ? null : p50 * 86_400,
  p85_seconds: p85 === null ? null : p85 * 86_400,
});

const snap = (day: number, lead: number | null): MetricSnapshot => ({
  captured_on: `2026-11-${String(day).padStart(2, "0")}`,
  window_days: 30,
  completed: 1,
  wip: 1,
  lead_time_p50_seconds: lead === null ? null : lead * 86_400,
  lead_time_p85_seconds: lead === null ? null : lead * 2 * 86_400,
  cycle_time_p50_seconds: null,
  cycle_time_p85_seconds: null,
  blocked_seconds: 0,
  flow_efficiency: null,
});

describe("LeadTimeCharts", () => {
  const threeSnaps = [snap(5, 2), snap(6, 3), snap(7, 1)];

  it("pairs the distribution and the trend under a Lead time heading", () => {
    render(<LeadTimeCharts distribution={dist(1, 2)} snapshots={threeSnaps} chartLabel="30d" />);
    expect(screen.getByRole("heading", { level: 3, name: "Lead time" })).toBeVisible();
    const dh = screen.getByRole("heading", { level: 4, name: "Lead time distribution" });
    const th = screen.getByRole("heading", { level: 4, name: "Lead time trend (30-day rolling)" });
    expect(dh.closest(".grid")).toHaveClass("gap-6", "lg:grid-cols-2");
    expect(dh.closest(".grid")).toBe(th.closest(".grid"));
    expect(
      screen.getByText("How many completed items fell into each lead-time bucket."),
    ).toBeVisible();
  });

  it("lead time trend hides under three points", () => {
    const { rerender } = render(
      <LeadTimeCharts
        distribution={dist(1, 2)}
        snapshots={[snap(5, 2), snap(6, 3)]}
        chartLabel="90d"
      />,
    );
    expect(screen.getByText(/Not enough daily snapshots/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Lead time trend" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Lead time trend (30-day rolling)" }),
    ).not.toBeInTheDocument();
    // The distribution spans the row, not half of a pair.
    const dh = screen.getByRole("heading", { level: 4, name: "Lead time distribution" });
    expect(dh.closest(".grid")).toBeNull();
    rerender(
      <LeadTimeCharts
        distribution={dist(1, 2)}
        snapshots={[snap(5, 2), snap(6, 3), snap(7, 3), snap(8, null)]}
        chartLabel="90d"
      />,
    );
    expect(screen.getByRole("img", { name: "Lead time trend" })).toBeInTheDocument();
  });

  it("draws only snapshots inside the distribution's window", () => {
    render(
      <LeadTimeCharts
        distribution={{ ...dist(1, 2), window_start: "2026-11-06T00:00:00Z" }}
        snapshots={[
          snap(4, 2),
          snap(6, 2),
          snap(7, 3),
          { ...snap(12, 3), captured_on: "2026-12-12" },
        ]}
        chartLabel="30d"
      />,
    );
    // Nov 4 is before the window and Dec 12 after it (it ends Dec 5): two left, too few.
    expect(
      screen.getByText("Not enough daily snapshots in this period to draw a trend."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Lead time trend" })).not.toBeInTheDocument();
  });

  it("draws the trend as straight segments with a dot per snapshot, and says what a point covers", () => {
    render(
      <LeadTimeCharts
        distribution={dist(1, 2)}
        snapshots={[snap(5, 2), snap(6, 3), snap(7, 1)]}
        chartLabel="30d"
      />,
    );
    const chart = screen.getByRole("img", { name: "Lead time trend" });
    expect(chart.querySelectorAll(".recharts-line-dot").length).toBeGreaterThanOrEqual(3);
    for (const path of chart.querySelectorAll("path.recharts-line-curve")) {
      expect(path.getAttribute("d")).not.toMatch(/C/);
    }
    expect(
      screen.getByText(
        "3 saved snapshots; each point covers the 30 days before it. Type and state filters don't apply.",
      ),
    ).toBeInTheDocument();
  });

  it("no longer says the distribution's percentiles can differ from the figures", async () => {
    render(<LeadTimeCharts distribution={dist(1, 2)} snapshots={[]} chartLabel="30d" />);
    await userEvent.click(screen.getByRole("button", { name: "About Lead time distribution" }));
    expect(
      await screen.findByText(/The dashed lines mark the exact P50 and P85/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/can differ from the figures above/)).not.toBeInTheDocument();
  });

  it("describes the trend by its help's first sentence, with the filter note once beneath", () => {
    render(<LeadTimeCharts distribution={dist(1, 2)} snapshots={threeSnaps} chartLabel="30d" />);
    const card = screen.getByRole("region", { name: "Lead time trend (30-day rolling)" });
    expect(
      within(card).getByText(
        "Each day's P50 and P85 lead time over the 30 days before it, so it can differ from the Lead time figures, which cover only the selected period.",
      ),
    ).toBeInTheDocument();
    expect(within(card).getAllByText(/filters do not apply|filters don't apply/i)).toHaveLength(1);
    expect(within(card).getByText(/^3 saved snapshots; .*don't apply\.$/)).toBeInTheDocument();
  });

  it("equal P50 and P85 render one merged label", () => {
    render(<LeadTimeCharts distribution={dist(1.2, 1.8)} snapshots={[]} chartLabel="90d" />);
    expect(screen.getByText("P50 = P85")).toBeInTheDocument();
    expect(screen.queryByText("P85")).not.toBeInTheDocument();
  });

  it("labels P50 and P85 apart when they differ", () => {
    render(<LeadTimeCharts distribution={dist(0.5, 2.5)} snapshots={[]} chartLabel="90d" />);
    expect(screen.getByText("P50 · 12h")).toBeInTheDocument();
    expect(screen.getByText("P85 · 2d 12h")).toBeInTheDocument();
  });

  it("says so when nothing completed", () => {
    render(<LeadTimeCharts distribution={dist(null, null, 0)} snapshots={[]} chartLabel="90d" />);
    expect(screen.getByText("No items completed in this window.")).toBeInTheDocument();
  });
});
