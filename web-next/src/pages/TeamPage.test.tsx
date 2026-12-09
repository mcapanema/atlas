import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Team } from "@/api/teams";
import TeamPage from "@/pages/TeamPage";
import {
  doraFixture,
  flowMetricsFixture,
  healthFixture,
  jsonResponse,
  requestUrl,
} from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { whole } from "@/test/whole";

const team = (id: string, name: string, source: Team["source"] = null): Team => ({
  id,
  organization_id: "o1",
  name,
  external_id: null,
  source,
  created_at: "2026-10-01T00:00:00Z",
  has_custom_rules: false,
  sprint_length_days: 14,
});

const day = (i: number, shrinking: boolean) => ({
  day: `2026-11-${String(5 + i).padStart(2, "0")}`,
  todo: 0,
  in_progress: shrinking && i === 7 ? -1 : 0,
  done: i,
});

/** The API's history window: 90 days (CHART_WINDOW_DAYS) unless the request names one. */
const historyStart = (days: number) =>
  new Date(Date.parse("2026-12-05T00:00:00Z") - days * 86_400_000).toISOString();

const history = (dataAsOf: string | null, days = 90, shrinking = false) => ({
  window_start: historyStart(days),
  window_end: "2026-12-05T00:00:00Z",
  days: Array.from({ length: 8 }, (_, i) => day(i, shrinking)),
  buckets: [
    { start: "2026-11-05T00:00:00Z", end: "2026-11-06T00:00:00Z", completed: 1 },
    { start: "2026-11-06T00:00:00Z", end: "2026-11-07T00:00:00Z", completed: 2 },
  ],
  bucket_days: 1,
  data_as_of: dataAsOf,
});

const metrics = { ...flowMetricsFixture, completed: 12, wip: 3 };

const stateTimes = {
  window_start: "2026-11-05",
  window_end: "2026-12-05",
  measured: 20,
  min_sample: 5,
  bottleneck: "In Review",
  bottleneck_team: null,
  states: [
    {
      state: "In Review",
      total_seconds: 1,
      share: 0.5,
      median_seconds: 86_400,
      items: 5,
      queue: 2,
      wait_state: false,
      team: null,
    },
  ],
};

const distribution = {
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  bins: [{ start_days: 0, end_days: 1, count: 2 }],
  p50_seconds: 3_600,
  p85_seconds: 7_200,
};

const aging = {
  now: "2026-12-05T00:00:00Z",
  cycle_time_percentile_seconds: 86_400,
  cycle_time_median_seconds: 43_200,
  percentile: 85,
  history_days: 90,
  items: [
    {
      work_item_id: "w1",
      title: "Stuck thing",
      state: "In Review",
      age_seconds: 200_000,
      over_percentile: true,
      assignee: "Hidden Person",
      blocked: false,
      over_median: true,
      type: "task",
    },
  ],
};

interface Setup {
  teams?: Team[];
  dataAsOf?: string | null;
  failing?: string;
  hanging?: string;
  forecast?: object;
  /** Answers a forecast asked about a target date, as a second Monte Carlo run would. */
  targeted?: object;
  /** Answers the flow metrics asked for a period that starts in October (the previous one). */
  previous?: object;
  /** Arrivals just under completions, so the backlog shrinks and the headline can lead with a stage or regression. */
  shrinking?: boolean;
}

function stubApi({
  teams = [team("t1", "Alpha"), team("t2", "Beta")],
  dataAsOf = null,
  failing,
  hanging,
  forecast = { completion: null },
  targeted,
  previous,
  shrinking = false,
}: Setup) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = requestUrl(input);
    if (hanging && url.includes(hanging)) return new Promise<Response>(() => {});
    if (failing && url.includes(failing)) return jsonResponse({ detail: "boom" }, 500);
    if (url.startsWith("/api/teams")) return jsonResponse(teams);
    if (url.startsWith("/api/metrics/history")) {
      const days = new URL(url, "http://x").searchParams.get("window_days");
      return jsonResponse(history(dataAsOf, days ? Number(days) : 90, shrinking));
    }
    if (url.startsWith("/api/metrics/state-times")) return jsonResponse(stateTimes);
    if (url.startsWith("/api/metrics/health"))
      return jsonResponse({ ...healthFixture, band: "warning" });
    if (url.startsWith("/api/metrics/dora")) return jsonResponse(doraFixture);
    if (url.startsWith("/api/metrics/bugs")) return jsonResponse({ state: "no_mapping" });
    if (url.startsWith("/api/metrics?")) {
      return jsonResponse(previous && url.includes("start=2026-10") ? previous : metrics);
    }
    if (url.startsWith("/api/work-items/states")) return jsonResponse(["To do", "In Review"]);
    if (url.startsWith("/api/metrics/lead-time-distribution")) return jsonResponse(distribution);
    if (url.startsWith("/api/metrics/aging-wip")) return jsonResponse(aging);
    if (url.startsWith("/api/metrics/snapshots")) return jsonResponse([]);
    if (url.startsWith("/api/forecasts/accuracy")) return jsonResponse({ evaluated: 0 });
    if (url.startsWith("/api/forecasts")) {
      return jsonResponse(targeted && url.includes("target_date") ? targeted : forecast);
    }
    return jsonResponse({}, 404);
  });
}

function Where() {
  const { search } = useLocation();
  return <output aria-label="location">{search}</output>;
}

function show(route: string) {
  return renderWithClient(
    <>
      <TeamPage />
      <Where />
    </>,
    route,
  );
}

const search = () => screen.getByLabelText("location").textContent ?? "";

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** The item filters live in a sheet behind the Filters button. */
async function openFilters(name: string | RegExp = /^Filters/) {
  fireEvent.click(await screen.findByRole("button", { name }));
  await screen.findByRole("button", { name: /^Work item types/ });
}

describe("TeamPage", () => {
  it("defaults to the last viewed team", async () => {
    window.localStorage.setItem("atlas-last-team", "t2");
    const fetchSpy = stubApi({});
    show("/teams");
    expect(await screen.findByRole("combobox", { name: "Team" })).toHaveTextContent("Beta");
    await waitFor(() =>
      expect(fetchSpy.mock.calls.some(([u]) => requestUrl(u).includes("team_id=t2"))).toBe(true),
    );
  });

  it("falls back to the first team and remembers it", async () => {
    stubApi({});
    show("/teams");
    expect(await screen.findByRole("combobox", { name: "Team" })).toHaveTextContent("Alpha");
    await waitFor(() => expect(window.localStorage.getItem("atlas-last-team")).toBe("t1"));
  });

  it("prefers the team in the URL and reads filters from it", async () => {
    window.localStorage.setItem("atlas-last-team", "t1");
    stubApi({});
    show("/teams?team=t2&window=90&types=bug,task&xstates=Done");
    expect(await screen.findByRole("combobox", { name: "Team" })).toHaveTextContent("Beta");
    expect(screen.getByRole("combobox", { name: "Analysis period" })).toHaveTextContent(
      "Last 90 days",
    );
    await openFilters("Filters (3 on)");
    expect(screen.getByRole("button", { name: /^Work item types/ })).toHaveTextContent("2 types");
    expect(screen.getByRole("button", { name: /^Excluded states/ })).toHaveTextContent(
      "Excluding 1",
    );
  });

  it("keeps filters in the URL", async () => {
    stubApi({});
    show("/teams?team=t1");
    await openFilters();
    fireEvent.click(screen.getByRole("button", { name: /^Work item types/ }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Bug" }));
    await waitFor(() => expect(search()).toContain("types=bug"));
    expect(search()).toContain("team=t1");
  });

  it("keeps the last reading on screen, marked busy, while a new filter loads", async () => {
    stubApi({ hanging: "types=bug" });
    const { container } = show("/teams?team=t1");
    expect(await screen.findByRole("region", { name: "Flow" })).toBeInTheDocument();
    const body = container.querySelector("[aria-busy]");
    expect(body).toHaveAttribute("aria-busy", "false");
    await openFilters();
    fireEvent.click(screen.getByRole("button", { name: /^Work item types/ }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Bug" }));
    await waitFor(() => expect(body).toHaveAttribute("aria-busy", "true"));
    // The open sheet hides the page from the accessibility tree; it is still on screen.
    expect(screen.getByRole("region", { name: "Flow", hidden: true })).toBeInTheDocument();
  });

  it("labels the type and state filters with their name and current choice", async () => {
    stubApi({});
    show("/teams?team=t1&types=bug");
    await openFilters("Filters (1 on)");
    expect(await screen.findByRole("button", { name: "Work item types: 1 type" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Excluded states: Exclude states" })).toBeVisible();
  });

  it("Reset clears the item filters and keeps the period and the team", async () => {
    stubApi({});
    show("/teams?team=t2&window=90&types=bug&xstates=Done");
    await openFilters("Filters (2 on)");
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(search()).not.toContain("types="));
    expect(search()).not.toContain("xstates=");
    expect(search()).toContain("window=90");
    expect(search()).toContain("team=t2");
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });

  it("has no Reset on the defaults", async () => {
    stubApi({});
    show("/teams?team=t1");
    await openFilters();
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });

  it("keeps a custom range and the team in the URL", async () => {
    stubApi({});
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    const end = await screen.findByLabelText("Range end");
    fireEvent.change(end, { target: { value: "2026-12-01" } });
    await waitFor(() => expect(search()).toContain("end=2026-12-01"));
    expect(search()).toContain("start=2026-11-05");
    expect(search()).toContain("team=t1");
    expect((await screen.findAllByText("5 Nov – 1 Dec 2026")).length).toBeGreaterThan(0);
  });

  it("ignores a half-typed custom date", async () => {
    stubApi({});
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    fireEvent.change(await screen.findByLabelText("Range start"), { target: { value: "" } });
    expect(search()).toContain("start=2026-11-05");
  });

  it("Sync is a secondary action after the filters", async () => {
    stubApi({ teams: [team("t1", "Alpha", "linear")] });
    show("/teams?team=t1");
    const sync = await screen.findByRole("button", { name: "Sync" });
    const last = screen.getByRole("button", { name: /^Filters/ });
    expect(last.compareDocumentPosition(sync) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sync).toHaveClass("border-border");
    expect(sync).not.toHaveClass("bg-primary");
  });

  it("has no Sync for a team made in Atlas", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("combobox", { name: "Team" });
    expect(screen.queryByRole("button", { name: "Sync" })).not.toBeInTheDocument();
  });

  it("shows the stale freshness warning", async () => {
    stubApi({ dataAsOf: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    show("/teams?team=t1");
    const warning = await screen.findByText(
      /Synced \d{1,2} [A-Z][a-z]{2} \d\d:\d\d · may be out of date/,
    );
    expect(warning).toHaveClass("text-status-watch");
    expect(warning).not.toHaveClass("text-destructive");
  });

  it("shows fresh data without a warning", async () => {
    stubApi({ dataAsOf: new Date().toISOString() });
    show("/teams?team=t1");
    expect(await screen.findByText(/^Synced \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
  });

  it("renders the headline and the diagram", async () => {
    stubApi({ shrinking: true });
    show("/teams?team=t1");
    expect(
      await screen.findByText(/In Review holds items longest, 1d typical\./),
    ).toBeInTheDocument();
    const diagram = screen.getByRole("list", { name: /how work moves/i });
    expect(within(diagram).getByText("Bottleneck")).toBeInTheDocument();
    expect(screen.getByText("Last 30 days · 6 Nov – 5 Dec 2026")).toBeInTheDocument();
  });

  it("names a custom range's comparison in the headline", async () => {
    const lead = flowMetricsFixture.lead_time;
    if (!lead) throw new Error("fixture has no lead time");
    const half = { p85_seconds: lead.p85_seconds / 2 };
    stubApi({
      previous: { ...metrics, lead_time: { ...lead, ...half } },
      shrinking: true,
    });
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    expect(
      await screen.findByText(/Lead time P85 up 100% \(3d 12h → 7d\) vs the previous 31 days\./),
    ).toBeVisible();
    expect(screen.getByText(/In Review holds items longest, 1d typical\./)).toBeVisible();
  });

  it("says Right now is today, not the range", async () => {
    stubApi({});
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    expect(await screen.findByText("As of today, not the selected range.")).toBeVisible();
  });

  it("does not say so on a preset", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Right now" });
    expect(screen.queryByText("As of today, not the selected range.")).toBeNull();
  });

  it("labels the range even when the forecast failed", async () => {
    stubApi({ failing: "/api/forecasts" });
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    expect(await screen.findByText(/Stages as of 5 Dec 2026/)).toBeVisible();
    const diagram = screen.getByRole("list", { name: /how work moves/i });
    expect(within(diagram).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("drops the forecast line from the copied summary once a refetch of it fails", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const completion = {
      trials: 1000,
      p50_date: "2026-12-20T00:00:00Z",
      p75_date: "2026-12-28T00:00:00Z",
      p85_date: "2027-01-12T00:00:00Z",
      p95_date: "2027-01-20T00:00:00Z",
      outcomes: [{ days: 15, trials: 200 }],
    };
    const full = {
      window_start: "2026-09-06T00:00:00Z",
      window_end: "2026-12-05T00:00:00Z",
      remaining: 40,
      iterations: [],
      confidence: 0.8,
      last_completed_at: null,
      completion,
    };
    const real = stubApi({ forecast: full });
    show("/teams?team=t1");
    fireEvent.click(await screen.findByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("P85 finish:");
    // Same data, but the forecast now fails: its stale answer must not be copied.
    const ok = real.getMockImplementation();
    if (!ok) throw new Error("stubApi installs an implementation");
    real.mockImplementation(async (input, init) =>
      requestUrl(input).startsWith("/api/forecasts?")
        ? jsonResponse({ detail: "boom" }, 500)
        : ok(input, init),
    );
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await screen.findAllByRole("button", { name: "Try again" });
    // The first click's "Copied" label is still showing.
    fireEvent.click(screen.getByRole("button", { name: /^(Copy summary|Copied)$/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1][0]).not.toContain("Forecast");
    vi.unstubAllGlobals();
  });

  it("wires a near-tie's net pace into the diagram, the forecast card and the summary", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    stubApi({
      shrinking: true,
      forecast: {
        window_start: "2026-09-06T00:00:00Z",
        window_end: "2026-12-05T00:00:00Z",
        remaining: 40,
        iterations: [],
        confidence: 0.8,
        last_completed_at: null,
        completion: {
          trials: 1000,
          p50_date: "2026-12-20T00:00:00Z",
          p75_date: "2026-12-28T00:00:00Z",
          p85_date: "2027-01-12T00:00:00Z",
          p95_date: "2027-01-20T00:00:00Z",
          outcomes: [{ days: 15, trials: 200 }],
        },
      },
    });
    show("/teams?team=t1");
    const diagram = await screen.findByRole("list", { name: "How work moves through the team" });
    const pace = whole(/^~[A-Z][a-z]{2} \d{4}$/);
    const card = (await screen.findByText("Plan on (net pace)")).closest("dl");
    // The diagram and the card both lead with the date to plan on; P85 sits under it.
    expect(within(diagram).getByText(pace)).toBeInTheDocument();
    expect(within(diagram).getByText(/^P85 .* if nothing new arrives$/)).toBeInTheDocument();
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText(pace)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("at this period's net pace");
    vi.unstubAllGlobals();
  });

  it("labels the default view's range with the window it names", async () => {
    stubApi({});
    show("/teams?team=t1");
    // History defaults to 90 days server-side; the label and range must still agree (30 days).
    expect(await screen.findByText("Last 30 days · 6 Nov – 5 Dec 2026")).toBeInTheDocument();
  });

  it("keeps the header when the diagram's data fails, and retries", async () => {
    const fetchSpy = stubApi({ failing: "/api/metrics/state-times" });
    show("/teams?team=t1");
    expect(await screen.findByText(/System diagram couldn't load/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Team" })).toBeInTheDocument();
    const before = fetchSpy.mock.calls.length;
    // The same query feeds the Time in state section, so it fails beside the diagram.
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    await waitFor(() => expect(fetchSpy.mock.calls.length).toBeGreaterThan(before));
  });

  it("shows health, delivery performance and flow figures after the diagram", async () => {
    stubApi({});
    show("/teams?team=t1");
    const diagram = await screen.findByRole("list", { name: /how work moves/i });
    const health = await screen.findByRole("region", { name: "Health" });
    const dora = await screen.findByRole("region", { name: "DORA" });
    const flow = await screen.findByRole("region", { name: "Flow" });
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(diagram, health)).toBe(true);
    expect(follows(health, dora)).toBe(true);
    expect(follows(dora, flow)).toBe(true);
  });

  it.each([
    ["/api/metrics/health", "Health", "DORA"],
    ["/api/metrics/dora", "DORA", "Health"],
    ["/api/metrics?", "Flow", "Health"],
    ["/api/metrics/state-times", "Flow", "Health"],
  ])("keeps the other sections when %s fails", async (failing, title, other) => {
    stubApi({ failing });
    show("/teams?team=t1");
    expect(
      (await screen.findAllByText(new RegExp(`${title} couldn't load`))).length,
    ).toBeGreaterThan(0);
    expect(await screen.findByRole("region", { name: other })).toBeInTheDocument();
  });

  it("asks for the previous period's flow figures by explicit dates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 6, 10));
    try {
      const fetchSpy = stubApi({});
      show("/teams?team=t1&window=7");
      await waitFor(() => {
        const flow = fetchSpy.mock.calls
          .map(([u]) => requestUrl(u))
          .filter((u) => u.startsWith("/api/metrics?"));
        expect(flow.filter((u) => u.includes("start=2026-11-23&end=2026-11-29"))).toHaveLength(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["hanging", "failing"] as const)(
    "shows all eight flow figures while the previous period is %s",
    async (how) => {
      // Only the previous-period flow request carries start= on the default view.
      const stubbed = "/api/metrics?team_id=t1&start=";
      const fetchSpy = stubApi({ [how]: stubbed });
      show("/teams?team=t1");
      // The stub must really catch the previous-period request, or this test proves nothing.
      await waitFor(() =>
        expect(fetchSpy.mock.calls.some(([u]) => requestUrl(u).startsWith(stubbed))).toBe(true),
      );
      const flow = await screen.findByRole("region", { name: "Flow" });
      expect(await within(flow).findAllByRole("article")).toHaveLength(8);
      expect(within(flow).queryByText(/vs previous|couldn't load/)).toBeNull();
    },
  );

  it("keeps definition tab stops to section titles", async () => {
    stubApi({});
    const { container } = show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const stops = container.querySelectorAll('.cursor-help[tabindex="0"]');
    expect(stops.length).toBeLessThanOrEqual(16);
  });

  it("TeamPage renders the evidence in the classic order", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const wanted = [
      "Evidence",
      "Flow over time",
      "Cumulative flow",
      "Daily throughput",
      "WIP over time",
      "Lead time",
      "Lead time distribution",
      "Bugs",
      "Time in state",
    ];
    const seen = screen
      .getAllByRole("heading")
      .map((h) => h.textContent ?? "")
      .filter((t) => wanted.includes(t));
    expect(seen).toEqual(wanted);
    expect(screen.queryByText("Hidden Person")).not.toBeInTheDocument();
  });

  it("puts Health right after the diagram, then right now, performance, flow, evidence", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const wanted = ["How work moves", "Health", "Right now", "DORA", "Flow", "Evidence"];
    const seen = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent ?? "")
      .filter((t) => wanted.includes(t));
    expect(seen).toEqual(wanted);
  });

  it("nests headings: sections h2, groups and cards below them", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const levels: [number, string][] = [
      [2, "Evidence"],
      [2, "Health"],
      [2, "Flow"],
      [2, "Right now"],
      [2, "How work moves"],
      [3, "Flow over time"],
      [3, "Lead time"],
      [3, "Bugs"],
      [3, "Time in state"],
      [3, "In progress now"],
      [3, "Completion forecast"],
      [4, "Cumulative flow"],
      [4, "Daily throughput"],
    ];
    for (const [level, name] of levels) {
      expect(screen.getByRole("heading", { level, name })).toBeInTheDocument();
    }
    // In document order no heading sits more than one level below the one before it.
    const order = screen
      .getAllByRole("heading")
      .map((h) => Number(h.tagName.slice(1)))
      .filter((n) => n >= 2);
    order.forEach((n, i) => {
      if (i > 0) expect(n).toBeLessThanOrEqual(order[i - 1] + 1);
    });
  });

  it("links to each section", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const nav = screen.getByRole("navigation", { name: "Sections" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "#work",
      "#health",
      "#now",
      "#dora",
      "#flow",
      "#evidence",
    ]);
    for (const l of links) {
      expect(document.getElementById((l.getAttribute("href") ?? "").slice(1))).not.toBeNull();
    }
  });

  it("tags each card with the window it covers", async () => {
    stubApi({});
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const chip = (name: string, text: string) =>
      within(screen.getByRole("region", { name })).getByText(text);
    expect(chip("Time in state", "30d")).toBeVisible();
    for (const name of ["In progress now", "Completion forecast"]) {
      expect(within(screen.getByRole("region", { name })).queryByText("Now")).toBeNull();
    }
    expect(chip("Cumulative flow", "30d")).toBeVisible();
  });

  it.each([
    ["a custom range", "start=2026-11-05&end=2026-12-01", "5 Nov – 1 Dec 2026"],
    ["a 7-day window", "window=7", "7d"],
  ])("chips follow %s, not the default 30d", async (_name, query, label) => {
    stubApi({});
    show(`/teams?team=t1&${query}`);
    await screen.findByRole("region", { name: "Completion forecast" });
    const cfd = await screen.findByRole("region", { name: "Cumulative flow" });
    expect(within(cfd).getByText(label)).toBeVisible();
    expect(within(cfd).queryByText(whole("30d"))).toBeNull();
    const bugs = screen.getByRole("region", { name: "Bugs" });
    expect(within(bugs).getByText(label)).toBeVisible();
    // Time in state follows the period too, matching the diagram.
    const state = screen.getByRole("region", { name: "Time in state" });
    expect(within(state).getByText(label)).toBeVisible();
    expect(within(state).queryByText(whole("90d"))).toBeNull();
  });

  it("TeamPage keeps other sections when bug metrics fail", async () => {
    stubApi({ failing: "/api/metrics/bugs" });
    show("/teams?team=t1");
    expect(await screen.findByText(/Bugs couldn't load/)).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Time in state" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "In progress now" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Completion forecast" })).toBeInTheDocument();
  });

  it("keeps Low confidence on the diagram's forecast when its accuracy history fails", async () => {
    stubApi({
      failing: "/api/forecasts/accuracy",
      forecast: { ...fullForecast, last_completed_at: null },
    });
    show("/teams?team=t1");
    const diagram = await screen.findByRole("list", { name: /how work moves/i });
    expect(await within(diagram).findByText("Low confidence")).toBeInTheDocument();
  });

  it("shows one forecast: the diagram and the section share one fetch", async () => {
    const forecast = {
      window_start: "2026-09-06T00:00:00Z",
      window_end: "2026-12-05T00:00:00Z",
      remaining: 12,
      iterations: [],
      confidence: null,
      last_completed_at: new Date().toISOString(),
      completion: {
        trials: 1000,
        p50_date: "2027-01-02T00:00:00Z",
        p75_date: "2027-01-06T00:00:00Z",
        p85_date: "2027-01-10T00:00:00Z",
        p95_date: "2027-01-20T00:00:00Z",
        outcomes: [{ days: 30, trials: 10 }],
      },
    };
    const fetchSpy = stubApi({ forecast });
    show("/teams?team=t1");
    await screen.findByRole("region", { name: "Completion forecast" });
    const diagram = await screen.findByRole("list", { name: /how work moves/i });
    expect(within(diagram).getByText(/done by 10 Jan 2027/)).toBeInTheDocument();
    const section = screen.getByRole("region", { name: "Completion forecast" });
    expect(await within(section).findByText(whole("10 Jan 2027"))).toBeInTheDocument();
    const forecastCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = requestUrl(input);
      return url.startsWith("/api/forecasts") && !url.startsWith("/api/forecasts/accuracy");
    });
    expect(forecastCalls).toHaveLength(1);
  });

  it("keeps the page's forecast dates when a target date is asked about", async () => {
    const run = (p85: string, confidence: number | null) => ({
      window_start: "2026-09-06T00:00:00Z",
      window_end: "2026-12-05T00:00:00Z",
      remaining: 12,
      iterations: [],
      confidence,
      last_completed_at: new Date().toISOString(),
      completion: {
        trials: 1000,
        p50_date: "2027-01-02T00:00:00Z",
        p75_date: "2027-01-06T00:00:00Z",
        p85_date: p85,
        p95_date: "2027-01-20T00:00:00Z",
        outcomes: [{ days: 30, trials: 10 }],
      },
    });
    stubApi({
      forecast: run("2027-01-10T00:00:00Z", null),
      targeted: run("2027-01-11T00:00:00Z", 0.64),
    });
    show("/teams?team=t1");
    const section = await screen.findByRole("region", { name: "Completion forecast" });
    fireEvent.change(await within(section).findByLabelText("Chance of finishing by"), {
      target: { value: "2027-01-15" },
    });
    expect(
      await within(section).findByText("64% of simulations finish by 15 Jan 2027"),
    ).toBeInTheDocument();
    // The second run answers only the odds; every date stays the one run the diagram shows.
    expect(within(section).getByText(whole("10 Jan 2027"))).toBeInTheDocument();
    expect(within(section).queryByText(whole("11 Jan 2027"))).not.toBeInTheDocument();
    const diagram = screen.getByRole("list", { name: /how work moves/i });
    expect(within(diagram).getByText(/done by 10 Jan 2027/)).toBeInTheDocument();
  });

  it("switches team through the URL", async () => {
    stubApi({});
    show("/teams?team=t1&window=14");
    fireEvent.click(await screen.findByRole("combobox", { name: "Team" }));
    const option = await screen.findByRole("option", { name: "Beta" });
    fireEvent.pointerDown(option);
    fireEvent.mouseUp(option);
    fireEvent.click(option);
    await waitFor(() => expect(search()).toContain("team=t2"));
    expect(search()).toContain("window=14");
  });

  it("starts the next team without the last team's what-if", async () => {
    stubApi({ forecast: fullForecast });
    show("/teams?team=t1");
    const input = await screen.findByLabelText("Assume remaining items");
    fireEvent.change(input, { target: { value: "40" } });
    expect(input).toHaveValue(40);
    fireEvent.click(screen.getByRole("combobox", { name: "Team" }));
    const option = await screen.findByRole("option", { name: "Beta" });
    fireEvent.pointerDown(option);
    fireEvent.mouseUp(option);
    fireEvent.click(option);
    await waitFor(() => expect(search()).toContain("team=t2"));
    expect(await screen.findByLabelText("Assume remaining items")).toHaveValue(null);
  });

  it("explains an empty workspace", async () => {
    stubApi({ teams: [] });
    show("/teams");
    expect(await screen.findByRole("heading", { name: "No teams yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Connectors" })).toHaveAttribute(
      "href",
      "/connectors",
    );
  });

  it("shows an error when the teams cannot load", async () => {
    stubApi({ failing: "/api/teams" });
    show("/teams");
    expect(await screen.findByText(/Teams couldn't load/)).toBeInTheDocument();
  });

  it("says nothing about the rest of the page when the page itself failed", async () => {
    stubApi({ failing: "/api/teams" });
    show("/teams");
    await screen.findByText(/Teams couldn't load/);
    expect(screen.queryByText(/The rest of the page is unaffected/)).not.toBeInTheDocument();
  });

  it("names why the diagram failed", async () => {
    stubApi({ failing: "/api/metrics/history" });
    show("/teams?team=t1");
    const alert = (await screen.findByText(/System diagram couldn't load/)).closest("[role=alert]");
    expect(alert).toHaveTextContent("Server error.");
  });

  it.each([
    "/api/metrics/history",
    "/api/metrics?",
    "/api/metrics/state-times",
    "/api/work-items/states",
  ])("reports a failed %s on the diagram instead of a false reading", async (failing) => {
    stubApi({ failing });
    show("/teams?team=t1");
    expect(await screen.findByText(/System diagram couldn't load/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: /how work moves/i })).not.toBeInTheDocument();
  });

  it.each(["/api/forecasts?", "/api/metrics/bugs"])(
    "still draws the diagram when %s fails, with only that part marked",
    async (failing) => {
      const spy = stubApi({ failing });
      show("/teams?team=t1");
      const list = await screen.findByRole("list", { name: /how work moves/i });
      expect(screen.queryByText(/System diagram couldn't load/)).not.toBeInTheDocument();
      // The rest of the diagram reads normally.
      expect(within(list).getByText("Arrivals")).toBeInTheDocument();
      expect(within(list).getByText("In Review")).toBeInTheDocument();

      expect(screen.getAllByText(/^Couldn't load/)).toHaveLength(1);
      const calls = () =>
        spy.mock.calls.filter(([input]) => requestUrl(input).includes(failing)).length;
      const before = calls();
      fireEvent.click(within(list.parentElement!).getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(calls()).toBeGreaterThan(before));
    },
  );

  it.each(["/api/forecasts?", "/api/metrics/bugs", "/api/work-items/states"])(
    "holds the diagram back while %s is loading",
    async (hanging) => {
      stubApi({ hanging });
      show("/teams?team=t1");
      await screen.findByRole("combobox", { name: "Team" });
      vi.useFakeTimers();
      try {
        await vi.advanceTimersByTimeAsync(1_000);
        expect(screen.queryByRole("list", { name: /how work moves/i })).not.toBeInTheDocument();
        expect(screen.queryByText(/holds items longest|Healthy \(/)).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("waits for health before writing the headline, so it is written once", async () => {
    stubApi({ hanging: "/api/metrics/health" });
    show("/teams?team=t1");
    await screen.findByRole("list", { name: /how work moves/i });
    vi.useFakeTimers();
    try {
      await vi.advanceTimersByTimeAsync(1_000);
      expect(screen.queryByText(/holds items longest|Healthy \(/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for the previous period before writing the headline, so it never says Healthy then flips", async () => {
    stubApi({ hanging: "start=2026-10" });
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    await screen.findByRole("list", { name: /how work moves/i });
    vi.useFakeTimers();
    try {
      await vi.advanceTimersByTimeAsync(1_000);
      expect(screen.queryByText(/holds items longest|Healthy \(/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds the headline while the bugs of a changed period are still the old period's", async () => {
    stubApi({ hanging: "/api/metrics/bugs?team_id=t1&start=2026-11-10", shrinking: true });
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    expect(await screen.findByText(/holds items longest/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Range start"), { target: { value: "2026-11-10" } });
    await waitFor(() => expect(search()).toContain("start=2026-11-10"));
    vi.useFakeTimers();
    try {
      await vi.advanceTimersByTimeAsync(1_000);
      expect(screen.queryByText(/holds items longest/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still writes the headline, without a regression, when the previous period fails", async () => {
    stubApi({ failing: "start=2026-10", shrinking: true });
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    expect(await screen.findByText(/holds items longest/)).toBeInTheDocument();
    expect(screen.queryByText(/vs the previous/)).not.toBeInTheDocument();
  });

  it("still writes the headline when health fails to load", async () => {
    stubApi({ failing: "/api/metrics/health", shrinking: true });
    show("/teams?team=t1");
    expect(await screen.findByText(/holds items longest/)).toBeInTheDocument();
  });

  it("shows Sync for a team as the API returns it, with an external id and no tracker", async () => {
    const real: Team = {
      ...team("t1", "Alpha"),
      external_id: "d5c9e0a1-0000-4000-8000-000000000001",
      created_at: "2026-10-01T00:00:00.000000Z",
    };
    stubApi({ teams: [real] });
    show("/teams?team=t1");
    expect(await screen.findByRole("button", { name: "Sync" })).toBeInTheDocument();
  });

  it("titles the page with the team name and leads with the headline", async () => {
    stubApi({ shrinking: true });
    show("/teams?team=t2");
    expect(await screen.findByRole("heading", { level: 1, name: "Beta" })).toBeVisible();
    expect(await screen.findByText(/holds items longest/)).toBeInTheDocument();
  });

  it("never writes a backwards range: a start past the end moves the end along", async () => {
    stubApi({});
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    fireEvent.change(await screen.findByLabelText("Range start"), {
      target: { value: "2026-12-20" },
    });
    await waitFor(() => expect(search()).toContain("start=2026-12-20"));
    expect(search()).toContain("end=2026-12-20");
  });

  it("drops excluded states when the team changes", async () => {
    stubApi({});
    show("/teams?team=t1&window=14&xstates=Done");
    fireEvent.click(await screen.findByRole("combobox", { name: "Team" }));
    const option = await screen.findByRole("option", { name: "Beta" });
    fireEvent.pointerDown(option);
    fireEvent.mouseUp(option);
    fireEvent.click(option);
    await waitFor(() => expect(search()).toContain("team=t2"));
    expect(search()).toContain("window=14");
    expect(search()).not.toContain("xstates");
  });

  it("drops the forecast what-if when the team changes", async () => {
    stubApi({});
    show("/teams?team=t1&window=14&assume=60");
    fireEvent.click(await screen.findByRole("combobox", { name: "Team" }));
    const option = await screen.findByRole("option", { name: "Beta" });
    fireEvent.pointerDown(option);
    fireEvent.mouseUp(option);
    fireEvent.click(option);
    await waitFor(() => expect(search()).toContain("team=t2"));
    expect(search()).not.toContain("assume");
  });
});

const fullForecast = {
  window_start: "2026-09-06T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  remaining: 12,
  iterations: [],
  confidence: null,
  last_completed_at: new Date().toISOString(),
  completion: {
    trials: 1000,
    p50_date: "2027-01-02T00:00:00Z",
    p75_date: "2027-01-06T00:00:00Z",
    p85_date: "2027-01-10T00:00:00Z",
    p95_date: "2027-01-20T00:00:00Z",
    outcomes: [{ days: 30, trials: 10 }],
  },
};

/** Query strings of every request whose URL starts with `prefix`. */
function paramsOf(fetchSpy: ReturnType<typeof stubApi>, prefix: string): URLSearchParams[] {
  return fetchSpy.mock.calls
    .map(([input]) => requestUrl(input))
    .filter((url) => url.startsWith(prefix))
    .map((url) => new URL(url, "http://x").searchParams);
}

const NO_PERIOD = ["window_days", "start", "end"];

describe("TeamPage window", () => {
  const WINDOWED = [
    "/api/metrics?",
    "/api/metrics/history",
    "/api/metrics/lead-time-distribution",
    "/api/metrics/dora",
    "/api/metrics/bugs",
    "/api/metrics/health",
  ];

  async function settle() {
    await screen.findByRole("region", { name: "Completion forecast" });
    await screen.findByRole("region", { name: "In progress now" });
    await screen.findByRole("region", { name: "Time in state" });
    await screen.findByRole("region", { name: "Lead time" });
  }

  function expectFixedSections(fetchSpy: ReturnType<typeof stubApi>) {
    for (const prefix of ["/api/forecasts?", "/api/metrics/aging-wip"]) {
      const calls = paramsOf(fetchSpy, prefix);
      expect(calls.length, prefix).toBeGreaterThan(0);
      for (const p of calls) {
        expect(p.get("types"), prefix).toBe("bug");
        for (const key of NO_PERIOD) expect(p.has(key), `${prefix} ${key}`).toBe(false);
      }
    }
    expect(
      screen.getByText(
        /^Based on \d+ completions in the last 90 days, whatever period is selected above/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/^Started and not yet finished, as of today\./)).toBeVisible();
  }

  /** The previous-period requests (flow, bugs, health): explicit dates before the page's period. */
  const previousFlow = (prefix: string, p: URLSearchParams, start?: string) =>
    ["/api/metrics?", "/api/metrics/bugs", "/api/metrics/health"].includes(prefix) &&
    p.has("start") &&
    p.get("start") !== start;

  it("sends the default 30-day window explicitly on every windowed request", async () => {
    const fetchSpy = stubApi({ forecast: fullForecast });
    show("/teams?team=t1");
    await settle();
    for (const prefix of WINDOWED) {
      const calls = paramsOf(fetchSpy, prefix);
      expect(calls.length, prefix).toBeGreaterThan(0);
      for (const p of calls) {
        if (prefix === "/api/metrics/history" && p.get("window_days") === "90") continue;
        if (previousFlow(prefix, p)) continue;
        expect(p.get("window_days"), prefix).toBe("30");
      }
    }
    expect(
      paramsOf(fetchSpy, "/api/metrics/history").some((p) => p.get("window_days") === "30"),
    ).toBe(true);
    expect(paramsOf(fetchSpy, "/api/metrics?").some((p) => p.get("window_days") === "30")).toBe(
      true,
    );
    // The diagram and Time in state share one windowed request: same numbers, no 90-day fetch.
    const windows = paramsOf(fetchSpy, "/api/metrics/state-times").map((p) => p.get("window_days"));
    expect(windows).toEqual(["30"]);
    expect(
      screen.getByText(
        "The diagram's states with their total time and typical time, and how many completed items each median rests on.",
      ),
    ).toBeVisible();
    // Bugs and health also ask for the previous period, by explicit dates.
    for (const prefix of ["/api/metrics/bugs", "/api/metrics/health"]) {
      expect(
        paramsOf(fetchSpy, prefix).some((p) => p.has("start")),
        prefix,
      ).toBe(true);
    }
    expect(screen.getByRole("img", { name: "Daily throughput (30d)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lead time distribution" })).toBeVisible();
  });

  it("follows ?window=7 except in the two fixed sections", async () => {
    const fetchSpy = stubApi({ forecast: fullForecast });
    show("/teams?team=t1&window=7&types=bug");
    await settle();
    for (const prefix of WINDOWED) {
      for (const p of paramsOf(fetchSpy, prefix)) {
        // The forecast's own basis lookup is a history request for its 90 days.
        if (prefix === "/api/metrics/history" && p.get("window_days") === "90") continue;
        if (previousFlow(prefix, p)) continue;
        expect(p.get("window_days"), prefix).toBe("7");
      }
    }
    // The skip above must not hide the page's own history: one request carries the 7 days.
    const histories = paramsOf(fetchSpy, "/api/metrics/history");
    expect(histories.some((p) => p.get("window_days") === "7")).toBe(true);
    expect(paramsOf(fetchSpy, "/api/metrics?").some((p) => p.get("window_days") === "7")).toBe(
      true,
    );
    expectFixedSections(fetchSpy);
  });

  it("sends a 3-day custom range to the windowed requests; fixed sections are unchanged", async () => {
    const fetchSpy = stubApi({ forecast: fullForecast });
    show("/teams?team=t1&start=2026-12-03&end=2026-12-05&types=bug");
    await settle();
    for (const prefix of WINDOWED) {
      for (const p of paramsOf(fetchSpy, prefix)) {
        if (prefix === "/api/metrics/history" && p.get("window_days") === "90") continue;
        if (previousFlow(prefix, p, "2026-12-03")) continue;
        expect(p.get("start"), prefix).toBe("2026-12-03");
        expect(p.get("end"), prefix).toBe("2026-12-05");
        expect(p.has("window_days"), prefix).toBe(false);
      }
    }
    const histories = paramsOf(fetchSpy, "/api/metrics/history");
    expect(
      histories.some((p) => p.get("start") === "2026-12-03" && p.get("end") === "2026-12-05"),
    ).toBe(true);
    expect(
      paramsOf(fetchSpy, "/api/metrics?").some(
        (p) => p.get("start") === "2026-12-03" && p.get("end") === "2026-12-05",
      ),
    ).toBe(true);
    expect(screen.getByText(/2 here at range end/)).toBeInTheDocument();
    const stateTimes = paramsOf(fetchSpy, "/api/metrics/state-times");
    expect(stateTimes.length).toBeGreaterThan(0);
    for (const p of stateTimes) {
      expect(p.get("start")).toBe("2026-12-03");
      expect(p.get("end")).toBe("2026-12-05");
      expect(p.has("window_days")).toBe(false);
    }
    expectFixedSections(fetchSpy);
  });
});
