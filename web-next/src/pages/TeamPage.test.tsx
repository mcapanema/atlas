import { fireEvent, screen, waitFor } from "@testing-library/react";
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

const day = (i: number) => ({
  day: `2026-11-${String(5 + i).padStart(2, "0")}`,
  todo: 0,
  in_progress: 0,
  done: i,
});

const history = (dataAsOf: string | null) => ({
  window_start: "2026-11-05T00:00:00Z",
  window_end: "2026-12-05T00:00:00Z",
  days: Array.from({ length: 8 }, (_, i) => day(i)),
  buckets: [],
  bucket_days: 1,
  data_as_of: dataAsOf,
});

const metrics = { ...flowMetricsFixture, completed: 7, wip: 3 };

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

interface Setup {
  teams?: Team[];
  dataAsOf?: string | null;
  failing?: string;
  hanging?: string;
}

function stubApi({
  teams = [team("t1", "Alpha"), team("t2", "Beta")],
  dataAsOf = null,
  failing,
  hanging,
}: Setup) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = requestUrl(input);
    if (hanging && url.includes(hanging)) return new Promise<Response>(() => {});
    if (failing && url.includes(failing)) return jsonResponse({ detail: "boom" }, 500);
    if (url.startsWith("/api/teams")) return jsonResponse(teams);
    if (url.startsWith("/api/metrics/history")) return jsonResponse(history(dataAsOf));
    if (url.startsWith("/api/metrics/state-times")) return jsonResponse(stateTimes);
    if (url.startsWith("/api/metrics/health"))
      return jsonResponse({ ...healthFixture, band: "warning" });
    if (url.startsWith("/api/metrics/dora")) return jsonResponse(doraFixture);
    if (url.startsWith("/api/metrics/bugs")) return jsonResponse({ state: "no_mapping" });
    if (url.startsWith("/api/metrics?")) return jsonResponse(metrics);
    if (url.startsWith("/api/work-items/states")) return jsonResponse(["To do", "In Review"]);
    if (url.startsWith("/api/forecasts")) return jsonResponse({ completion: null });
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
    expect(screen.getByRole("button", { name: "Work item types" })).toHaveTextContent("2 types");
    expect(screen.getByRole("button", { name: "Excluded states" })).toHaveTextContent(
      "Excluding 1",
    );
  });

  it("keeps filters in the URL", async () => {
    stubApi({});
    show("/teams?team=t1");
    fireEvent.click(await screen.findByRole("button", { name: "Work item types" }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "bug" }));
    await waitFor(() => expect(search()).toContain("types=bug"));
    expect(search()).toContain("team=t1");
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
    const last = screen.getByRole("button", { name: "Excluded states" });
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
    const warning = await screen.findByText(/Synced 3 days ago · may be out of date/);
    expect(warning).toHaveClass("text-destructive");
  });

  it("shows fresh data without a warning", async () => {
    stubApi({ dataAsOf: new Date().toISOString() });
    show("/teams?team=t1");
    expect(await screen.findByText(/^Synced \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
  });

  it("renders the headline and the diagram", async () => {
    stubApi({});
    show("/teams?team=t1");
    expect(await screen.findByText(/In Review is the constraint/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: /how work moves/i })).toBeInTheDocument();
    expect(screen.getByText("Bottleneck")).toBeInTheDocument();
    expect(screen.getAllByText("Last 30 days · 5 Nov – 5 Dec 2026").length).toBeGreaterThan(0);
  });

  it("keeps the header when the diagram's data fails, and retries", async () => {
    const fetchSpy = stubApi({ failing: "/api/forecasts" });
    show("/teams?team=t1");
    expect(await screen.findByText(/System diagram couldn't load/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Team" })).toBeInTheDocument();
    const before = fetchSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchSpy.mock.calls.length).toBeGreaterThan(before));
  });

  it("shows health, delivery performance and flow figures after the diagram", async () => {
    stubApi({});
    show("/teams?team=t1");
    const diagram = await screen.findByRole("list", { name: /how work moves/i });
    const health = await screen.findByRole("region", { name: "Delivery health" });
    const dora = await screen.findByRole("region", { name: "Delivery performance" });
    const flow = await screen.findByRole("region", { name: "Flow figures" });
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(diagram, health)).toBe(true);
    expect(follows(health, dora)).toBe(true);
    expect(follows(dora, flow)).toBe(true);
  });

  it.each([
    ["/api/metrics/health", "Delivery health", "Delivery performance"],
    ["/api/metrics/dora", "Delivery performance", "Delivery health"],
    ["/api/metrics?", "Flow figures", "Delivery health"],
    ["/api/metrics/state-times", "Flow figures", "Delivery health"],
  ])("keeps the other sections when %s fails", async (failing, title, other) => {
    stubApi({ failing });
    show("/teams?team=t1");
    expect(
      (await screen.findAllByText(new RegExp(`${title} couldn't load`))).length,
    ).toBeGreaterThan(0);
    expect(await screen.findByRole("region", { name: other })).toBeInTheDocument();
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

  it.each(["/api/forecasts", "/api/metrics/bugs", "/api/work-items/states"])(
    "reports a failed %s on the diagram instead of a false reading",
    async (failing) => {
      stubApi({ failing });
      show("/teams?team=t1");
      expect(await screen.findByText(/System diagram couldn't load/)).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: /how work moves/i })).not.toBeInTheDocument();
    },
  );

  it.each(["/api/forecasts", "/api/metrics/bugs", "/api/work-items/states"])(
    "holds the diagram back while %s is loading",
    async (hanging) => {
      stubApi({ hanging });
      show("/teams?team=t1");
      await screen.findByRole("combobox", { name: "Team" });
      await new Promise((r) => setTimeout(r, 100));
      expect(screen.queryByRole("list", { name: /how work moves/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/is the constraint/)).not.toBeInTheDocument();
    },
  );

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
    stubApi({});
    show("/teams?team=t2");
    expect(await screen.findByRole("heading", { level: 1, name: "Beta" })).toBeVisible();
    expect(await screen.findByText(/is the constraint/)).toBeInTheDocument();
  });

  it("rejects a range whose start passes its end", async () => {
    stubApi({});
    show("/teams?team=t1&start=2026-11-05&end=2026-12-05");
    fireEvent.change(await screen.findByLabelText("Range start"), {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(screen.getByLabelText("Range end"), { target: { value: "2026-11-01" } });
    expect(search()).toContain("start=2026-11-05");
    expect(search()).toContain("end=2026-12-05");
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
});
