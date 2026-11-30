import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./EChart", () => ({ EChart: () => <div data-testid="echart" /> }));

import type { MetricsFilters } from "../api/metrics";
import { bugMetricsFixture, mockMetricsFetch, requestUrl } from "../test/fixtures";
import { renderWithClient } from "../test/render";
import { BugsSection } from "./BugsSection";

afterEach(() => {
  vi.restoreAllMocks();
});

function renderSection(overrides: Record<string, unknown> = {}, filters: MetricsFilters = {}) {
  mockMetricsFetch({ "/api/metrics/bugs": bugMetricsFixture(overrides) });
  return renderWithClient(<BugsSection teamId="team-1" filters={filters} />);
}

const fixRow = (fixed: number, open: number) => ({
  fixed,
  median_seconds: fixed > 0 ? 172800 : null,
  open,
  oldest_open_seconds: open > 0 ? 432000 : null,
});

describe("BugsSection", () => {
  it("shows the ratios, the chart and the lead-time table when the state is ok", async () => {
    renderSection();

    expect(await screen.findByText("Bugs (30d)")).toBeInTheDocument();
    expect(screen.getByText("0.31")).toBeInTheDocument();
    expect(screen.getByText("14 bugs / 45 non-bug items")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByText("30 of 75")).toBeInTheDocument();
    expect(screen.getByText("Created vs. completed")).toBeInTheDocument();
    expect(screen.getByTestId("echart")).toBeInTheDocument();
    expect(screen.getByText("Counts as bug: bug")).toBeInTheDocument();
    expect(screen.queryByText(/Too few (non-bug|completed) items/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks for a mapping, with a link to the team's rules, when no label maps to bug", async () => {
    renderSection({ state: "no_mapping", bug_labels: [], priorities: [] });

    expect(await screen.findByText("No label counts as a bug for this team.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Metric rules/ })).toHaveAttribute(
      "href",
      "/metric-rules?team=team-1",
    );
    expect(screen.queryByText("Bug share")).not.toBeInTheDocument();
  });

  it("names the mapped labels when no item carries them", async () => {
    renderSection({ state: "no_matches", bug_labels: ["defeito", "Bug"], priorities: [] });

    expect(
      await screen.findByText(
        "No bug found up to the end of this period for the label(s) defeito, Bug. If the team marks bugs with another label, map it in Metric rules.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Bug lead time by priority")).not.toBeInTheDocument();
  });

  it("shows bug inflow and outflow as tiles", async () => {
    renderSection();

    const tile = (title: string) => screen.getByText(title).closest(".stat")!;
    await screen.findByText("Bugs created");
    expect(tile("Bugs created").querySelector(".stat__value")).toHaveTextContent(/^14$/);
    // The same count as the All bugs Fixed column, which also reads 30.
    expect(tile("Bugs fixed").querySelector(".stat__value")).toHaveTextContent(/^30$/);
  });

  it("flags a main number below the evidence floor", async () => {
    renderSection({ created: 1, non_bug_completed: 3, per_item: 0.33 });

    expect(await screen.findByText("Too few non-bug items (3 of 5)")).toBeInTheDocument();
    expect(screen.getByText("0.33")).toBeInTheDocument();
  });

  it("flags a bug share below the evidence floor", async () => {
    renderSection({ completed: 1, all_completed: 2, share: 0.5 });

    expect(await screen.findByText("Too few completed items (2 of 5)")).toBeInTheDocument();
  });

  it("flags a lead-time row below the evidence floor with an icon, not text", async () => {
    renderSection();

    const icon = await screen.findByRole("img", { name: "Too few fixed bugs (2 of 5)" });
    expect(screen.queryByText("Too few fixed bugs (2 of 5)")).not.toBeInTheDocument();
    fireEvent.focus(icon);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Too few fixed bugs (2 of 5)");
  });

  it("keeps the floor icon on the same line as the median", async () => {
    renderSection();

    const icon = await screen.findByRole("img", { name: "Too few fixed bugs (2 of 5)" });
    // jsdom has no layout: the class pins the hook; .median-cell's nowrap in index.css does the work.
    expect(icon.closest("td")).toHaveClass("median-cell");
  });

  it("shows no floor icon at zero fixed bugs or at the floor", async () => {
    renderSection({
      all_bugs: fixRow(5, 1),
      priorities: [
        { priority: "urgent", ...fixRow(0, 1) },
        { priority: "high", ...fixRow(5, 0) },
      ],
    });

    await screen.findByText("Bug lead time by priority");
    expect(screen.queryByRole("img", { name: /Too few fixed bugs/ })).not.toBeInTheDocument();
  });

  it("shows a dash for a null ratio and keeps its counts", async () => {
    renderSection({ created: 12, non_bug_completed: 0, per_item: null });

    expect(await screen.findByText("12 bugs / 0 non-bug items")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("Too few non-bug items (0 of 5)")).not.toBeInTheDocument();
  });

  it("lists All bugs first, then each priority, with No priority for none", async () => {
    renderSection();

    await screen.findByText("Bug lead time by priority");
    const firstCells = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.querySelector("td")?.textContent);
    expect(firstCells).toEqual(["All bugs", "Urgent", "High", "Medium", "Low", "No priority"]);
  });

  it("notes bugs with an unknown priority", async () => {
    renderSection({
      unknown_priority: 4,
      all_bugs: fixRow(30, 6),
    });

    expect(
      await screen.findByText(
        "Priority unknown for 4 bugs (not synced yet, or not sent by the source).",
      ),
    ).toBeInTheDocument();
  });

  it("says the type filter does not apply only when one is set", async () => {
    const plain = renderSection();
    await screen.findByText("Bugs (30d)");
    expect(screen.queryByText(/type filter does not apply/)).not.toBeInTheDocument();
    plain.unmount();
    vi.restoreAllMocks();

    renderSection({}, { types: ["story"] });

    expect(
      await screen.findByText("The type filter does not apply to this section."),
    ).toBeInTheDocument();
  });

  it("never sends the type filter, but keeps the period and excluded states", async () => {
    renderSection({}, { types: ["story"], windowDays: 90, excludeStates: ["Canceled"] });

    await screen.findByText("Bugs (90d)");
    const urls = vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input));
    expect(urls).toEqual([
      "/api/metrics/bugs?team_id=team-1&window_days=90&exclude_states=Canceled",
    ]);
  });

  it("hides the label line when no label maps to bug", async () => {
    renderSection({ bug_labels: [] });

    await screen.findByText("Bugs (30d)");
    expect(screen.queryByText(/Counts as bug/)).not.toBeInTheDocument();
  });

  it("ends the card help with the data date", async () => {
    renderSection();

    fireEvent.focus(await screen.findByText("Bugs (30d)"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/Data as of \S+ \d\d:\d\d\.$/);
  });

  it.each([
    ["Created vs. completed", "Metric rules set the longest window that buckets per day."],
    ["Bug lead time by priority", "in working days on the team calendar"],
    ["Priority", "current priority in its tracker"],
    ["Median", "Half of them took less."],
    ["Fixed", "Bugs completed in the window."],
    ["Open", "Bugs not completed or canceled at the end of the period"],
    ["Oldest open", "reads lower than its calendar age in the tracker"],
    [
      "New bugs per non-bug item completed",
      "0.25 means about 1 new bug for every 4 non-bug items completed",
    ],
    [
      "New bugs per non-bug item completed",
      "A rising value means more bugs for each non-bug item completed, or fewer non-bug items completed",
    ],
    ["New bugs per non-bug item completed", "Compare it with this team's earlier periods"],
    ["Bug share", "Its total includes the bugs completed, so it is larger than the non-bug count"],
    ["Bug share", "A low share is good only when Bugs created also stays low"],
  ])("explains %s on focus: %s", async (label, help) => {
    renderSection();

    fireEvent.focus(await screen.findByText(label));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(help);
  });

  it.each([
    [7, "bugs completed in each week of the window", "The oldest week is shorter"],
    [1, "bugs completed in each day of the window", null],
  ])("names the chart's bucket from the data (%i days)", async (bucketDays, bucket, oldest) => {
    // The day/week cut-over is a team rule (daily_bucket_max_days), so the help reads the data.
    renderSection({ bucket_days: bucketDays });

    fireEvent.focus(await screen.findByText("Created vs. completed"));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent(bucket);
    if (oldest) expect(tip).toHaveTextContent(oldest);
    else expect(tip).not.toHaveTextContent("oldest week");
  });

  it("hides the chart for a single bucket", async () => {
    renderSection({ buckets: [bugMetricsFixture().buckets[0]] });

    await screen.findByText("Bugs (30d)");
    expect(screen.queryByTestId("echart")).not.toBeInTheDocument();
  });

  it("renders nothing and fetches nothing without a team", () => {
    mockMetricsFetch();
    const { container } = renderWithClient(<BugsSection teamId={undefined} filters={{}} />);

    expect(container).toBeEmptyDOMElement();
    const urls = vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input));
    expect(urls).toEqual([]);
  });
});
