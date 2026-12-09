import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { FlowHistory, FlowMetrics, MetricsFilters, StateTimes } from "@/api/metrics";
import type { MetricSnapshot } from "@/api/snapshots";
import { flowHistoryFixture, flowMetricsFixture, stats } from "@/test/fixtures";
import { FlowFigures } from "./FlowFigures";

const stateTimes = (wait: boolean): StateTimes => ({
  window_start: "2026-11-05",
  window_end: "2026-12-05",
  measured: 20,
  min_sample: 5,
  bottleneck: null,
  bottleneck_team: null,
  states: [
    {
      state: "In Review",
      total_seconds: 1,
      share: 0.5,
      median_seconds: 1,
      items: 5,
      queue: 0,
      wait_state: wait,
      team: null,
    },
  ],
});

const snap = (day: string, p50: number, p85: number): MetricSnapshot => ({
  captured_on: day,
  window_days: 30,
  completed: 10,
  wip: 5,
  lead_time_p50_seconds: p50,
  lead_time_p85_seconds: p85,
  cycle_time_p50_seconds: p50 / 2,
  cycle_time_p85_seconds: p85 / 2,
  blocked_seconds: 0,
  flow_efficiency: null,
});
const SNAPSHOTS = [
  snap("2026-12-01", 200_000, 600_000),
  snap("2026-12-02", 230_000, 610_000),
  snap("2026-12-03", 259_200, 604_800),
];

const RANGE: MetricsFilters = { start: "2026-11-20", end: "2026-12-05" };

function show(
  wait = true,
  ranged = false,
  metrics = flowMetricsFixture,
  phrase = "in the last 30 days",
  extra: { previous?: FlowMetrics; history?: FlowHistory; snapshots?: MetricSnapshot[] } = {},
) {
  return render(
    <MemoryRouter>
      <FlowFigures
        metrics={metrics}
        stateTimes={stateTimes(wait)}
        view={ranged ? RANGE : { windowDays: 30 }}
        phrase={phrase}
        {...extra}
      />
    </MemoryRouter>,
  );
}

const tile = (name: string) => screen.getByRole("article", { name });

describe("FlowFigures", () => {
  it("names the window the lead and cycle time figures cover", () => {
    show();
    expect(tile("Lead time")).toHaveTextContent("Items finished in the last 30 days.");
    expect(tile("Cycle time")).toHaveTextContent("Items finished in the last 30 days.");
  });

  it("shows the gap between P50 and P85 as the meaning line", () => {
    show();
    expect(tile("Lead time")).toHaveTextContent(
      "P85 is 2.3× the P50. The wider the gap, the harder dates are to promise.",
    );
    expect(tile("Cycle time")).toHaveTextContent("P85 is 2× the P50. The wider the gap");
    expect(tile("Queue time")).toHaveTextContent("P85 is 2× the P50.");
    expect(tile("Queue time")).not.toHaveTextContent("promise");
  });

  it("gives every figure a plain meaning line", () => {
    show();
    for (const line of [
      "Time finished work was flagged blocked. A Blocked workflow state counts in Time in state instead.",
      "Items finished in this period.",
      "Items started and not yet finished, right now.",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it("groups the figures as questions", () => {
    show();
    for (const name of [
      "How fast does work finish?",
      "Where does work wait?",
      "How much is moving?",
    ]) {
      expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    }
    expect(tile("Throughput")).toHaveTextContent("24");
    expect(tile("WIP")).toHaveTextContent("9");
    expect(tile("Flow efficiency")).toHaveTextContent("42%");
  });

  it("flow efficiency reads Not measured and links to metric rules", () => {
    show(false);
    const link = within(tile("Flow efficiency")).getByRole("link", {
      name: "Not measured — set waiting states",
    });
    expect(link).toHaveAttribute("href", "/metric-rules");
    expect(link).toHaveClass("link");
    expect(screen.queryByText("42%")).not.toBeInTheDocument();
  });

  it("shows Touch time as not measured without waiting states, and says what Queue time then covers", () => {
    show(false);
    expect(
      within(tile("Touch time")).getByRole("link", { name: "Not measured — set waiting states" }),
    ).toHaveAttribute("href", "/metric-rules");
    expect(tile("Touch time")).not.toHaveTextContent("P50");
    expect(tile("Queue time")).toHaveTextContent(
      "Without waiting states, only the wait before work started.",
    );
    expect(tile("Queue time")).toHaveTextContent("P50");
  });

  it("measures Touch time and keeps the Queue time meaning when waiting states exist", () => {
    show(true);
    expect(within(tile("Touch time")).queryByRole("link")).toBeNull();
    expect(tile("Touch time")).toHaveTextContent("P50");
    expect(tile("Queue time")).not.toHaveTextContent("Without waiting states");
  });

  it("says how Blocked time differs from a Blocked state", () => {
    show();
    expect(tile("Blocked time")).toHaveTextContent(
      "Time finished work was flagged blocked. A Blocked workflow state counts in Time in state instead.",
    );
  });

  it("dashes missing stats and labels a ranged WIP", () => {
    show(true, true, {
      ...flowMetricsFixture,
      lead_time: null,
      cycle_time: null,
      queue_time: null,
      touch_time: null,
    });
    expect(tile("WIP")).toBeInTheDocument();
    expect(
      screen.getByText("Items started and not yet finished, at the end of the range."),
    ).toBeInTheDocument();
    expect(tile("Lead time")).toHaveTextContent("—");
    expect(screen.getAllByText("No work finished in this period.")).toHaveLength(4);
    expect(tile("Queue time")).toHaveTextContent("—");
  });

  // Texts copied verbatim from classic FlowDashboard.tsx.
  it("every figure label keeps its definition tooltip", async () => {
    show();
    const labels: Record<string, string[]> = {
      "Lead time": [
        "Median time from an item arriving to being completed. It arrives when created, or when it leaves Triage if the team's metric rules say so. Half of completed items took less than this.",
        "85% of items went from arriving to completed in this time or less. The number to quote when committing to a date.",
      ],
      "Cycle time": [
        "Median time from work starting on an item to it being completed. Excludes the wait before it was picked up.",
        "85% of items went from started to completed in this time or less.",
      ],
      "Queue time": [
        "Median time an item spent waiting: from arriving until work started, plus any time it was blocked or in a waiting state (Metric rules) while in progress.",
        "85% of items waited this long or less.",
      ],
      "Touch time": [
        "Median time an item was in progress, not blocked and not in a waiting state.",
        "85% of items took this long or less.",
      ],
      "Blocked time": [
        "Time the items completed in the last 30 days spent blocked while in progress (start to done), summed across items.",
      ],
      "Flow efficiency": [
        "For each completed item, the share of its in-progress time that was not blocked and not in a waiting state, averaged across items. Waiting before work started isn't counted here (see Queue time). Waiting states such as In Review are listed per team in Metric rules; a team that lists none and rarely marks work blocked reads close to 100%.",
      ],
      Throughput: [
        "Work items completed in the last 30 days. Counted at the moment an item reached a done state. Items created already done (logged after the fact) are left out of every metric, unless the team's metric rules include them.",
      ],
      WIP: [
        "Work items in progress right now: started, and not yet completed, moved back, or canceled. Not an average over the window.",
      ],
    };
    for (const [label, helps] of Object.entries(labels)) {
      await userEvent.click(screen.getByRole("button", { name: `About ${label}` }));
      for (const h of helps) expect(await screen.findByText(h)).toBeVisible();
      await userEvent.keyboard("{Escape}");
    }
  });

  it("words a custom range as dates, not as a duration", async () => {
    show(true, true, flowMetricsFixture, "between 5 Nov and 5 Dec 2026");
    await userEvent.click(screen.getByRole("button", { name: "About Throughput" }));
    expect(
      await screen.findByText(/^Work items completed between 5 Nov and 5 Dec 2026\./),
    ).toBeVisible();
  });

  it("shows P50 and P85 side by side at the same size", () => {
    show();
    for (const name of ["Lead time", "Cycle time", "Queue time", "Touch time"]) {
      const t = within(tile(name));
      expect(t.getByText("P50")).toBeInTheDocument();
      expect(t.getByText("P85")).toBeInTheDocument();
    }
    const lead = within(tile("Lead time"));
    expect(lead.getByText("3d")).toHaveClass("figure-lg");
    expect(lead.getByText("7d")).toHaveClass("figure-lg");
  });

  it("compares P50 and P85 each with the previous period", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      previous: { ...flowMetricsFixture, lead_time: stats(345_600, 432_000) },
    });
    const lead = within(tile("Lead time"));
    expect(lead.getByText("↓ 25% · better")).toHaveClass("text-status-healthy");
    expect(lead.getByText("↑ 40% · worse")).toHaveClass("text-status-watch");
  });

  it("draws lead and cycle time P50 and P85 trends from snapshots in the period", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", { snapshots: SNAPSHOTS });
    expect(
      within(tile("Lead time")).getByRole("img", {
        name: "Lead time P50 and P85 across the period, each over the 30 days before it",
      }),
    ).toBeInTheDocument();
    expect(
      within(tile("Cycle time")).getByRole("img", {
        name: "Cycle time P50 and P85 across the period, each over the 30 days before it",
      }),
    ).toBeInTheDocument();
    expect(within(tile("Queue time")).queryByRole("img")).toBeNull();
    // The lines cover 30 days each, not this period: said in words, not only to screen readers.
    expect(
      within(tile("Lead time")).getByText(/Lines: each day's 30-day P50 and P85\./),
    ).toBeVisible();
  });

  it("drops the 30-day percentile trends on a period shorter than 30 days", () => {
    render(
      <MemoryRouter>
        <FlowFigures
          metrics={flowMetricsFixture}
          stateTimes={stateTimes(true)}
          view={{ windowDays: 7 }}
          phrase="in the last 7 days"
          snapshots={SNAPSHOTS}
        />
      </MemoryRouter>,
    );
    // A 30-day line can't show a 7-day change, so beside "↑ 52%" it read as flat.
    expect(within(tile("Lead time")).queryByRole("img")).toBeNull();
    expect(within(tile("Lead time")).queryByText(/Lines: each day's/)).toBeNull();
  });

  it("drops the percentile trends when type or state filters are on", () => {
    render(
      <MemoryRouter>
        <FlowFigures
          metrics={flowMetricsFixture}
          stateTimes={stateTimes(true)}
          view={{ windowDays: 30, types: ["Bug"] }}
          phrase="in the last 30 days"
          snapshots={SNAPSHOTS}
        />
      </MemoryRouter>,
    );
    expect(within(tile("Lead time")).queryByRole("img")).toBeNull();
  });

  it("waits for three snapshots before drawing a percentile trend", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      snapshots: SNAPSHOTS.slice(0, 2),
    });
    expect(within(tile("Lead time")).queryByRole("img")).toBeNull();
    // No line to key, so no swatches either.
    expect(tile("Lead time").querySelector(".bg-chart-1")).toBeNull();
  });

  it("ignores snapshots outside the period", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      snapshots: SNAPSHOTS.map((s) => ({ ...s, captured_on: "2026-10-01" })),
    });
    expect(within(tile("Lead time")).queryByRole("img")).toBeNull();
  });

  it("shows the change from the previous period", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      previous: { ...flowMetricsFixture, completed: 30, lead_time: stats(345_600, 604_800) },
    });
    expect(within(tile("Throughput")).getByText("↓ 20% vs previous 30 days · worse")).toHaveClass(
      "text-status-watch",
    );
    expect(within(tile("Lead time")).getByText("↓ 25% · better")).toHaveClass(
      "text-status-healthy",
    );
  });

  it("without a previous period, no delta rows", () => {
    show();
    expect(screen.queryAllByText(/vs previous/)).toHaveLength(0);
    expect(screen.getAllByRole("article")).toHaveLength(8);
  });

  it("labels carry no period suffix", () => {
    show();
    for (const name of ["Throughput", "WIP", "Blocked time"]) expect(tile(name)).toBeVisible();
    expect(screen.queryByText(/\((7d|30d|now)\)/)).toBeNull();
  });

  it("names the period and its comparison once", () => {
    show();
    expect(screen.getByRole("heading", { name: "Flow" })).toBeInTheDocument();
    expect(screen.getByText("Last 30 days, compared with the 30 days before")).toBeInTheDocument();
  });

  it("names a custom range and its comparison", () => {
    show(true, true);
    expect(
      screen.getByText("20 Nov – 5 Dec 2026, compared with the 16 days before"),
    ).toBeInTheDocument();
  });

  it("draws throughput and WIP sparklines from history", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", { history: flowHistoryFixture });
    expect(
      within(tile("Throughput")).getByRole("img", { name: /Items finished per day/ }),
    ).toBeInTheDocument();
    expect(
      within(tile("WIP")).getByRole("img", { name: /Work in progress each day/ }),
    ).toBeInTheDocument();
  });

  it("leaves a partial oldest bucket out of the throughput sparkline", () => {
    const [a, b, c] = flowHistoryFixture.buckets;
    const weekly = (buckets: FlowHistory["buckets"]): FlowHistory => ({
      ...flowHistoryFixture,
      bucket_days: 7,
      buckets,
    });
    const short = { ...a, start: "2026-11-30T00:00:00Z", end: "2026-12-02T00:00:00Z" };
    const week = (x: typeof b, start: string, end: string) => ({ ...x, start, end });
    // One full bucket beside a two-day one is not a line.
    const { unmount } = show(true, false, flowMetricsFixture, "in the last 30 days", {
      history: weekly([short, week(b, "2026-11-25T00:00:00Z", "2026-12-02T00:00:00Z")]),
    });
    expect(screen.queryByRole("img", { name: /Items finished per week/ })).not.toBeInTheDocument();
    unmount();
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      history: weekly([
        short,
        week(b, "2026-11-25T00:00:00Z", "2026-12-02T00:00:00Z"),
        week(c, "2026-12-02T00:00:00Z", "2026-12-09T00:00:00Z"),
      ]),
    });
    expect(screen.getByRole("img", { name: /Items finished per week/ })).toBeInTheDocument();
  });

  it("names a weekly throughput bucket", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      history: {
        ...flowHistoryFixture,
        bucket_days: 7,
        buckets: flowHistoryFixture.buckets.map((b, i) => ({
          ...b,
          start: `2026-11-${String(10 + 7 * i).padStart(2, "0")}T00:00:00Z`,
          end: `2026-11-${String(17 + 7 * i).padStart(2, "0")}T00:00:00Z`,
        })),
      },
    });
    expect(screen.getByRole("img", { name: /Items finished per week/ })).toBeInTheDocument();
  });

  it("flow efficiency not measured shows no delta", () => {
    show(false, false, flowMetricsFixture, "in the last 30 days", {
      previous: { ...flowMetricsFixture, flow_efficiency: 0.5 },
    });
    const fe = tile("Flow efficiency");
    expect(
      within(fe).getByRole("link", { name: "Not measured — set waiting states" }),
    ).toBeVisible();
    expect(fe).not.toHaveTextContent(/vs previous|About the same|No earlier/);
  });

  it("flow efficiency compares in points", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      previous: { ...flowMetricsFixture, flow_efficiency: 0.3 },
    });
    expect(tile("Flow efficiency")).toHaveTextContent("↑ 12 pts vs previous 30 days");
  });

  it("zero blocked time against zero reads about the same", () => {
    show(true, false, { ...flowMetricsFixture, blocked_seconds: 0 }, "in the last 30 days", {
      previous: { ...flowMetricsFixture, blocked_seconds: 0 },
    });
    expect(tile("Blocked time")).toHaveTextContent("About the same as the previous 30 days");
  });

  it("a missing current P50 has no delta row, even with earlier data", () => {
    show(true, false, { ...flowMetricsFixture, lead_time: null }, "in the last 30 days", {
      previous: flowMetricsFixture,
    });
    expect(tile("Lead time")).not.toHaveTextContent(/vs previous|About the same|No earlier/);
  });

  it("a previous period with no completions has nothing to compare", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      previous: {
        ...flowMetricsFixture,
        completed: 0,
        lead_time: null,
        cycle_time: null,
        queue_time: null,
        touch_time: null,
        blocked_seconds: 0,
        wip: 0,
        flow_efficiency: null,
      },
    });
    expect(screen.getAllByText("No earlier data to compare")).toHaveLength(8);
    expect(screen.queryAllByText(/from 0/)).toHaveLength(0);
  });

  it("WIP compares two instants", () => {
    show(true, false, { ...flowMetricsFixture, wip: 4 }, "in the last 30 days", {
      previous: { ...flowMetricsFixture, wip: 3 },
    });
    expect(tile("WIP")).toHaveTextContent("↑ 33% vs 30 days earlier");
  });
});
