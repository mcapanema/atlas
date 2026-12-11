import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { AgingItem, AgingWip, BugMetrics, StateTimes } from "@/api/metrics";
import { AgingWorkSection } from "./AgingWorkSection";
import { BugsSection } from "./BugsSection";
import { StateBadge } from "./StateBadge";
import { StateTimeSection } from "./StateTimeSection";

const order = ["Backlog", "In Progress", "In Review", "Done"];

const item = (over: Partial<AgingItem> = {}): AgingItem => ({
  work_item_id: "w1",
  title: "Fix the thing",
  state: "In Review",
  age_seconds: 5 * 86_400,
  over_percentile: false,
  assignee: "Someone Private",
  blocked: false,
  over_median: false,
  type: "task",
  ...over,
});

const aging = (items: AgingItem[], percentile = 85): AgingWip => ({
  now: "2026-12-05T00:00:00Z",
  cycle_time_percentile_seconds: 86_400,
  cycle_time_median_seconds: 43_200,
  items,
  percentile,
  history_days: 90,
});

const inRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("AgingWorkSection", () => {
  it("long titles clamp to two lines", () => {
    inRouter(
      <AgingWorkSection data={aging([item({ title: "A very long title" })])} order={order} />,
    );
    const link = screen.getByRole("link", { name: "A very long title" });
    expect(link.className).toContain("line-clamp-2");
    expect(link).toHaveClass("link");
    expect(link.getAttribute("title")).toBe("A very long title");
  });

  it("phone rows carry state, age and flag under the title", () => {
    inRouter(
      <AgingWorkSection
        data={aging([item({ over_percentile: true, blocked: true, type: "bug" })])}
        order={order}
      />,
    );
    const titleCell = screen.getByRole("link", { name: "Fix the thing" }).closest("td")!;
    const line = titleCell.querySelector(".sm\\:hidden") as HTMLElement;
    expect(line).not.toBeNull();
    for (const text of ["In Review", "5d", "Past P85", "Blocked", "Bug"]) {
      expect(within(line).getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole("columnheader", { name: "State" })).toHaveClass("max-sm:hidden");
  });

  it("AgingWorkSection marks items past P85 with text", () => {
    inRouter(
      <AgingWorkSection
        data={aging([
          item({ over_percentile: true }),
          item({ work_item_id: "w2", over_median: true, blocked: true, type: "bug" }),
          item({ work_item_id: "w3" }),
        ])}
        order={order}
      />,
    );
    // Each appears twice: the desktop cell and the phone line.
    expect(screen.getAllByText("Past P85")).toHaveLength(2);
    expect(screen.getAllByText("Past P50")).toHaveLength(2);
    // Half of all items pass P50 by definition: a quiet word, the tone kept for P85 and Blocked.
    expect(screen.getAllByText("Past P50")[0]).toHaveClass("text-muted-foreground");
    expect(screen.getAllByText("Past P85")[0]).toHaveClass("text-status-breach");
    expect(screen.getAllByText("Blocked")).toHaveLength(2);
    expect(screen.getAllByText("Bug")).toHaveLength(2);
  });

  it("leads with the rows past P85 or blocked, and all after the toggle", () => {
    const items = [
      item({ work_item_id: "a", title: "Flagged old", over_percentile: true }),
      item({ work_item_id: "b", title: "Fine one" }),
      item({ work_item_id: "c", title: "Stuck one", blocked: true }),
      item({ work_item_id: "d", title: "Median one", over_median: true }),
      item({ work_item_id: "e", title: "Fine two" }),
    ];
    inRouter(<AgingWorkSection data={aging(items)} order={order} />);
    expect(screen.getByText("Flagged old")).toBeInTheDocument();
    expect(screen.getByText("Stuck one")).toBeInTheDocument();
    // Half of all items pass P50 by definition: that alone doesn't earn a place up front.
    expect(screen.queryByText("Median one")).not.toBeInTheDocument();
    expect(screen.queryByText("Fine one")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all 5" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Show all 5" })).toHaveClass("border-border");
    fireEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(screen.getByText("Median one")).toBeInTheDocument();
    const back = screen.getByRole("button", { name: "Show only past P85 or blocked" });
    expect(back).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(back);
    expect(screen.queryByText("Fine one")).not.toBeInTheDocument();
  });

  it("shows every row when the toggle would reveal only one", () => {
    const items = [
      item({ work_item_id: "a", title: "Flagged old", over_percentile: true }),
      item({ work_item_id: "b", title: "Fine one" }),
    ];
    inRouter(<AgingWorkSection data={aging(items)} order={order} />);
    expect(screen.getByText("Fine one")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Show/ })).not.toBeInTheDocument();
  });

  it("shows the 5 oldest with a toggle when nothing is flagged", () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      item({ work_item_id: `w${i}`, title: `Item ${i}` }),
    );
    inRouter(<AgingWorkSection data={aging(items)} order={order} />);
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.getByText("Item 4")).toBeInTheDocument();
    expect(screen.queryByText("Item 5")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getAllByRole("link")).toHaveLength(7);
  });

  it("in progress names the flag baseline", () => {
    inRouter(<AgingWorkSection data={aging([item()])} order={order} />);
    expect(
      screen.getByText(/Flags compare each item's age with cycle times of the last 90 days\./),
    ).toBeTruthy();
  });

  it("gives aging item links the shared link look", () => {
    inRouter(<AgingWorkSection data={aging([item()])} order={order} />);
    expect(screen.getByRole("link", { name: "Fix the thing" })).toHaveClass("link");
  });

  it("offers no toggle when every row is already shown", () => {
    inRouter(<AgingWorkSection data={aging([item()])} order={order} />);
    expect(screen.queryByRole("button", { name: /^Show/ })).not.toBeInTheDocument();
  });

  it("shows no assignee and links each item to its detail page", () => {
    inRouter(<AgingWorkSection data={aging([item()])} order={order} />);
    expect(screen.queryByText("Someone Private")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /owner|assignee/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix the thing" })).toHaveAttribute(
      "href",
      "/work-items/w1",
    );
  });

  it("explains a median-only flag for a P50 team percentile", () => {
    inRouter(<AgingWorkSection data={aging([item()], 50)} order={order} />);
    expect(screen.getByRole("heading", { name: "In progress now" })).toBeInTheDocument();
    expect(screen.getByText(/^Started and not yet finished, as of today\./)).toBeInTheDocument();
  });
});

const times = (over: Partial<StateTimes> = {}): StateTimes => ({
  window_start: "2026-11-05",
  window_end: "2026-12-05",
  measured: 20,
  min_sample: 5,
  bottleneck: "In Review",
  bottleneck_team: null,
  states: [
    {
      state: "In Review",
      total_seconds: 172_800,
      share: 0.004,
      median_seconds: 86_400,
      items: 5,
      queue: 2,
      wait_state: true,
      team: null,
    },
    {
      state: "In Progress",
      total_seconds: 86_400,
      share: 0.5,
      median_seconds: 3_600,
      items: 5,
      queue: 0,
      wait_state: false,
      team: null,
    },
  ],
  ...over,
});

describe("StateTimeSection", () => {
  it("lists states in workflow order, as the diagram does, not by total time", () => {
    render(<StateTimeSection data={times()} order={order} window="30d" />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("In Progress"),
      expect.stringContaining("In Review"),
    ]);
  });

  it("is an h3 group with nothing deeper", () => {
    render(<StateTimeSection data={times()} order={order} window="30d" />);
    expect(screen.getByRole("heading", { level: 3, name: "Time in state" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4 })).not.toBeInTheDocument();
  });

  it("names wait states in words, with no second bottleneck badge", () => {
    render(<StateTimeSection data={times()} order={order} window="30d" />);
    expect(screen.queryByText("90-day bottleneck")).not.toBeInTheDocument();
    expect(screen.getByText("wait")).toBeInTheDocument();
  });

  it("follows the selected period and has four columns", () => {
    render(<StateTimeSection data={times()} order={order} window="30d" />);
    expect(screen.getByText("30d")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The diagram's states with their total time and typical time, and how many completed items each median rests on.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Over the last 90 days/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "State",
      "Total",
      "Median",
      "Items",
    ]);
  });

  it("has no range-end column", () => {
    render(<StateTimeSection data={times()} order={order} window="5 Nov – 5 Dec 2026" />);
    expect(screen.queryByRole("columnheader", { name: /range end|state now/ })).toBeNull();
  });

  it("counts the items behind each state's median", () => {
    const base = times();
    render(
      <StateTimeSection
        data={times({ states: [{ ...base.states[0], items: 12 }, base.states[1]] })}
        order={order}
        window="30d"
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Items" })).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The diagram's states with their total time and typical time, and how many completed items each median rests on.",
      ),
    ).toBeInTheDocument();
  });

  it("notes a state row resting on too few items", () => {
    const base = times();
    render(
      <StateTimeSection
        data={times({ states: [{ ...base.states[0], items: 1 }, base.states[1]] })}
        order={order}
        window="30d"
      />,
    );
    expect(screen.getAllByText("Too few items (1 of 5)")).toHaveLength(1);
  });

  it("explains a missing bottleneck", () => {
    const { rerender } = render(
      <StateTimeSection
        data={times({ bottleneck: null, measured: 2 })}
        order={order}
        window="30d"
      />,
    );
    expect(
      screen.getByText("No bottleneck yet: 2 of 5 completed items measured."),
    ).toBeInTheDocument();
    rerender(<StateTimeSection data={times({ bottleneck: null })} order={order} window="30d" />);
    expect(screen.getByText("No bottleneck yet: no in-cycle time measured.")).toBeInTheDocument();
  });
});

describe("StateBadge", () => {
  it("badges states by kind", () => {
    render(
      <>
        {["Backlog", "In Progress", "Done", "Duplicate"].map((s) => (
          <StateBadge key={s} state={s} order={order} />
        ))}
      </>,
    );
    expect(screen.getByText("Duplicate")).toHaveClass("line-through");
    expect(screen.getByText("Backlog")).toHaveClass("border-dashed");
  });
});

const priorities = (["urgent", "high", "medium", "low", "none"] as const).map((priority) => ({
  priority,
  fixed: 1,
  median_seconds: 86_400,
  open: 0,
  oldest_open_seconds: null,
}));

const bugs = (over: Partial<BugMetrics> = {}): BugMetrics => ({
  state: "ok",
  bug_labels: ["Bug"],
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  bucket_days: 7,
  buckets: [
    { start: "2026-11-05T00:00:00Z", end: "2026-11-12T00:00:00Z", created: 2, completed: 1 },
    { start: "2026-11-12T00:00:00Z", end: "2026-11-19T00:00:00Z", created: 1, completed: 3 },
  ],
  created: 3,
  completed: 4,
  non_bug_completed: 3,
  all_completed: 7,
  per_item: 1,
  share: 0.57,
  min_sample: 5,
  all_bugs: { fixed: 4, median_seconds: 86_400, open: 1, oldest_open_seconds: 172_800 },
  priorities,
  unknown_priority: 2,
  data_as_of: "2026-12-05T10:00:00Z",
  ...over,
});

const showBugs = (data: BugMetrics, typeFiltered = false, previous?: BugMetrics) =>
  inRouter(
    <BugsSection
      data={data}
      teamId="t1"
      windowText="30d"
      phrase="between 5 Nov and 5 Dec 2026"
      typeFiltered={typeFiltered}
      previous={previous}
      days={30}
    />,
  );

describe("BugsSection", () => {
  it("compares bugs created and new bugs per item with the previous period", () => {
    showBugs(bugs({ created: 34, per_item: 1.2 }), false, bugs({ created: 20, per_item: 1 }));
    expect(screen.getByText("↑ 70% vs previous 30 days · worse")).toBeInTheDocument();
    expect(screen.getByText("↑ 20% vs previous 30 days · worse")).toBeInTheDocument();
  });

  it("keeps the help text out of the lead-time heading's accessible name", () => {
    showBugs(bugs({ created: 34 }));
    expect(screen.getByRole("heading", { name: "Bug lead time by priority" })).toBeInTheDocument();
  });

  it("nests its sub-headings one level under the Bugs card", () => {
    showBugs(bugs(), true);
    expect(screen.getByRole("heading", { level: 3, name: "Bugs" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 4, name: "Bug lead time by priority" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Created vs fixed" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 5 })).not.toBeInTheDocument();
  });

  it("shows no change rows without a usable previous period", () => {
    showBugs(bugs({ created: 34 }));
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument();
    cleanup();
    showBugs(bugs({ created: 34 }), false, bugs({ state: "no_mapping" }));
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument();
  });

  it("shows no change row for a figure that has no value now", () => {
    showBugs(bugs({ per_item: null }), false, bugs({ per_item: 1 }));
    expect(screen.queryByText(/No earlier data/)).not.toBeInTheDocument();
  });

  it("shows ratios, the flow chart and lead time by priority", () => {
    showBugs(bugs(), true);
    expect(screen.getByText("3 bugs / 3 non-bug items")).toBeInTheDocument();
    expect(screen.getByText("Too few non-bug items (3 of 5)")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Bugs created and fixed" })).toBeInTheDocument();
    expect(screen.getByText("No priority")).toBeInTheDocument();
    expect(
      screen.getByText("Priority unknown for 2 bugs (not synced yet, or not sent by the source)."),
    ).toBeInTheDocument();
    expect(screen.getByText("Bug label: “Bug”")).toBeInTheDocument();
    expect(screen.getByText("The type filter does not apply to this section.")).toBeInTheDocument();
  });

  it("calls fixed bugs fixed everywhere", () => {
    showBugs(bugs(), true);
    const chart = screen.getByRole("img", { name: "Bugs created and fixed" });
    // The legend and the screen-reader table both say it.
    expect(within(chart.parentElement as HTMLElement).getAllByText("Fixed").length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText("Completed")).not.toBeInTheDocument();
  });

  it("names the bug labels", () => {
    showBugs(bugs({ bug_labels: ["bug", "defect"] }), true);
    expect(screen.getByText("Bug labels: “bug”, “defect”")).toBeInTheDocument();
  });

  it("says what each bug count covers under the figure", () => {
    showBugs(bugs());
    expect(screen.getByText("created in this period")).toBeInTheDocument();
    expect(screen.getByText("fixed in this period")).toBeInTheDocument();
    expect(screen.queryByText("inflow")).not.toBeInTheDocument();
  });

  it("says its help covers the period", async () => {
    render(<StateTimeSection data={times()} order={order} window="30d" />);
    await userEvent.click(screen.getByRole("button", { name: "About Time in state" }));
    expect(await screen.findByText(/completed in the period spent/)).toBeInTheDocument();
  });

  it("words the inflow and outflow definitions with the period's phrase", async () => {
    showBugs(bugs());
    expect(screen.queryByRole("button", { name: "About Bugs created" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "About Bugs" }));
    expect(screen.getByRole("dialog", { name: "Bugs" })).toHaveTextContent(
      "Bugs created: Bugs created between 5 Nov and 5 Dec 2026, by creation date: the inflow.",
    );
  });

  it("leaves the bug share to the diagram caption instead of repeating it", () => {
    showBugs(bugs());
    expect(screen.queryByText("Bug share")).not.toBeInTheDocument();
  });

  it("shows dashes when a ratio has no denominator", () => {
    showBugs(
      bugs({ per_item: null, share: null, buckets: [], bug_labels: [], unknown_priority: 0 }),
    );
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/no trend to draw/)).toBeInTheDocument();
  });

  it("points to Metric rules when no label counts as a bug", () => {
    showBugs(bugs({ state: "no_mapping" }));
    expect(screen.getByText("No label counts as a bug for this team.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Map a bug label/ });
    expect(link).toHaveAttribute("href", "/metric-rules?team=t1");
    expect(link).toHaveClass("link");
  });

  it("names the labels searched when none matched", () => {
    showBugs(bugs({ state: "no_matches", data_as_of: null }));
    expect(screen.getByText(/for the label\(s\) Bug/)).toBeInTheDocument();
  });
});
