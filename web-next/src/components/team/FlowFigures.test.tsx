import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { FlowHistory, FlowMetrics, MetricsFilters, StateTimes } from "@/api/metrics";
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

const RANGE: MetricsFilters = { start: "2026-11-20", end: "2026-12-05" };

function show(
  wait = true,
  ranged = false,
  metrics = flowMetricsFixture,
  phrase = "in the last 30 days",
  extra: { previous?: FlowMetrics; history?: FlowHistory } = {},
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
  it("shows the P50 large and a meaning line carrying both percentiles", () => {
    show();
    const lead = tile("Lead time P50");
    expect(lead).toHaveTextContent("3d");
    expect(lead).not.toHaveTextContent("P50 · P85");
    expect(lead).toHaveTextContent(
      "Half the work finished within 3d of being created; 85% within 7d.",
    );
    expect(tile("Cycle time P50")).toHaveTextContent(
      "Half the work finished within 1d of being started; 85% within 2d.",
    );
  });

  it("gives every figure a plain meaning line", () => {
    show();
    for (const line of [
      "Typical waiting time: before work starts, plus time blocked or in a wait state.",
      "Typical time from start to done, not counting waiting or blocked time.",
      "Total time finished work spent blocked.",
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
    const link = screen.getByRole("link", { name: "Not measured — set waiting states" });
    expect(link).toHaveAttribute("href", "/metric-rules");
    expect(screen.queryByText("42%")).not.toBeInTheDocument();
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
    expect(tile("Lead time P50")).toHaveTextContent("—");
    expect(screen.getAllByText("No work finished in this period.")).toHaveLength(2);
    expect(tile("Queue time P50")).toHaveTextContent("—");
  });

  // Texts copied verbatim from classic FlowDashboard.tsx.
  it("every figure label keeps its definition tooltip", async () => {
    show();
    const labels: Record<string, string[]> = {
      "Lead time P50": [
        "Median time from an item arriving to being completed. It arrives when created, or when it leaves Triage if the team's metric rules say so. Half of completed items took less than this.",
        "85% of items went from arriving to completed in this time or less. The number to quote when committing to a date.",
      ],
      "Cycle time P50": [
        "Median time from work starting on an item to it being completed. Excludes the wait before it was picked up.",
        "85% of items went from started to completed in this time or less.",
      ],
      "Queue time P50": [
        "Median time an item spent waiting: from arriving until work started, plus any time it was blocked or in a waiting state (Metric rules) while in progress.",
      ],
      "Touch time P50": [
        "Median time an item was in progress, not blocked and not in a waiting state.",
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
      const trigger = screen.getByText(label);
      expect(trigger).toHaveAttribute("tabindex", "0");
      fireEvent.focus(trigger);
      for (const help of helps) {
        await waitFor(() => expect(screen.getByText(help)).toBeInTheDocument());
      }
      fireEvent.blur(trigger);
    }
  });

  it("words a custom range as dates, not as a duration", async () => {
    show(true, true, flowMetricsFixture, "between 5 Nov and 5 Dec 2026");
    fireEvent.focus(screen.getByText("Throughput"));
    await waitFor(() =>
      expect(
        screen.getByText(/^Work items completed between 5 Nov and 5 Dec 2026\./),
      ).toBeInTheDocument(),
    );
  });

  it("pairs each duration P50 with its P85", () => {
    show();
    expect(tile("Lead time P50")).toHaveTextContent("3d");
    expect(within(tile("Lead time P50")).getByText("P85 7d")).toBeInTheDocument();
  });

  it("shows the change from the previous period", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      previous: { ...flowMetricsFixture, completed: 30, lead_time: stats(345_600, 604_800) },
    });
    expect(within(tile("Throughput")).getByText("↓ 20% vs previous 30 days")).toHaveClass(
      "text-status-watch",
    );
    expect(within(tile("Lead time P50")).getByText("↓ 25% vs previous 30 days")).toHaveClass(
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

  it("names a weekly throughput bucket", () => {
    show(true, false, flowMetricsFixture, "in the last 30 days", {
      history: { ...flowHistoryFixture, bucket_days: 7 },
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
    expect(tile("Lead time P50")).not.toHaveTextContent(/vs previous|About the same|No earlier/);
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
