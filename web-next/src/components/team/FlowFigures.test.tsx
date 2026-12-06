import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { StateTimes } from "@/api/metrics";
import { flowMetricsFixture } from "@/test/fixtures";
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

function show(
  wait = true,
  ranged = false,
  metrics = flowMetricsFixture,
  phrase = "in the last 30 days",
) {
  return render(
    <MemoryRouter>
      <FlowFigures
        metrics={metrics}
        stateTimes={stateTimes(wait)}
        windowText="30d"
        phrase={phrase}
        ranged={ranged}
      />
    </MemoryRouter>,
  );
}

describe("FlowFigures", () => {
  it("shows the P50 large and a meaning line carrying both percentiles", () => {
    show();
    const lead = screen.getByText("Lead time P50").closest("div")!;
    expect(lead).toHaveTextContent("3d");
    expect(lead).not.toHaveTextContent("P50 · P85");
    expect(lead).toHaveTextContent(
      "Half the work finished within 3d of being created; 85% within 7d.",
    );
    expect(screen.getByText("Cycle time P50").closest("div")).toHaveTextContent(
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
    expect(screen.getByText("Throughput (30d)").closest("div")).toHaveTextContent("24");
    expect(screen.getByText("WIP (now)").closest("div")).toHaveTextContent("9");
    expect(screen.getByText("Flow efficiency").closest("div")).toHaveTextContent("42%");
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
    expect(screen.getByText("WIP (at range end)")).toBeInTheDocument();
    expect(
      screen.getByText("Items started and not yet finished, at the end of the range."),
    ).toBeInTheDocument();
    expect(screen.getByText("Lead time P50").closest("div")).toHaveTextContent("—");
    expect(screen.getAllByText("No work finished in this period.")).toHaveLength(2);
    expect(screen.getByText("Queue time P50").closest("div")).toHaveTextContent("—");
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
      "Blocked time (30d)": [
        "Time the items completed in the last 30 days spent blocked while in progress (start to done), summed across items.",
      ],
      "Flow efficiency": [
        "For each completed item, the share of its in-progress time that was not blocked and not in a waiting state, averaged across items. Waiting before work started isn't counted here (see Queue time). Waiting states such as In Review are listed per team in Metric rules; a team that lists none and rarely marks work blocked reads close to 100%.",
      ],
      "Throughput (30d)": [
        "Work items completed in the last 30 days. Counted at the moment an item reached a done state. Items created already done (logged after the fact) are left out of every metric, unless the team's metric rules include them.",
      ],
      "WIP (now)": [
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
    fireEvent.focus(screen.getByText("Throughput (30d)"));
    await waitFor(() =>
      expect(
        screen.getByText(/^Work items completed between 5 Nov and 5 Dec 2026\./),
      ).toBeInTheDocument(),
    );
  });
});
