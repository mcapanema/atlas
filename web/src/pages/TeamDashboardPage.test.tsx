import { fireEvent, screen, waitFor } from "@testing-library/react";
import { theme } from "antd";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../components/EChart", () => ({
  EChart: () => <div data-testid="echart" />,
}));

import { jsonResponse, mockMetricsFetch, teamFixture, requestUrl } from "../test/fixtures";
import { renderWithClient } from "../test/render";
import { TeamDashboardPage } from "./TeamDashboardPage";

function mockFetch() {
  mockMetricsFetch({ "/api/teams": [teamFixture] });
}

function renderPage(initialEntry = "/teams") {
  return renderWithClient(<TeamDashboardPage />, [initialEntry]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

const syncJob = {
  id: "job1",
  organization_id: "org1",
  kind: "team",
  trigger: "manual",
  phase: null,
  error: null,
};

describe("TeamDashboardPage", () => {
  it("wraps the team selector and each filter in one row, control by control", async () => {
    mockFetch();

    renderPage(`/teams?team=${teamFixture.id}`);

    await screen.findByRole("combobox", { name: "Analysis period" });
    const row = screen.getByRole("combobox", { name: "Team" }).closest(".ant-flex");
    expect(row).toHaveClass("ant-flex-wrap-wrap");
    for (const name of ["Team", "Analysis period", "Work item types", "Excluded states"]) {
      const control = screen.getByRole("combobox", { name });
      expect(control.closest(".ant-flex")).toBe(row);
      // No box between a control and the row: a nested Space wraps as one block.
      const space = control.closest(".ant-space");
      expect(space === null || space.contains(row)).toBe(true);
    }
  });
  it("shows the dashboard after selecting a team", async () => {
    mockFetch();

    renderPage();

    fireEvent.mouseDown(await screen.findByRole("combobox"));
    fireEvent.click(await screen.findByTitle("Platform"));

    // Wait for the full render (all 6 charts): FlowDashboard's loading skeleton gates
    // ForecastCard's mount on metrics/history, so its own forecast fetch starts later
    // and can still be pending when just the stat tiles have appeared.
    await waitFor(() => expect(screen.getAllByTestId("echart")).toHaveLength(6));
    expect(screen.getByText("Throughput (30d)")).toBeInTheDocument();
  });

  it("deep-links a team via the ?team= search param", async () => {
    mockFetch();

    renderPage(`/teams?team=${teamFixture.id}`);

    await waitFor(() => expect(screen.getByText("Throughput (30d)")).toBeInTheDocument());
    const urls = vi.mocked(globalThis.fetch).mock.calls.map((c) => requestUrl(c[0]));
    expect(urls).toContain(`/api/metrics?team_id=${teamFixture.id}`);
  });

  it("links a team with its own rules to them", async () => {
    mockMetricsFetch({ "/api/teams": [{ ...teamFixture, has_custom_rules: true }] });

    renderPage(`/teams?team=${teamFixture.id}`);

    const link = await screen.findByRole("link", { name: "Custom rules" });
    expect(link).toHaveAttribute("href", `/metric-rules?team=${teamFixture.id}`);
  });

  it("shows an error when teams fail to load", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({}, 500));

    renderPage();

    await waitFor(() => expect(screen.getByText("Failed to load teams")).toBeInTheDocument());
  });

  it("prompts for a team before fetching metrics", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse([]));

    renderPage();

    await waitFor(() =>
      expect(screen.getByText("Select a team to see its dashboard.")).toBeInTheDocument(),
    );
  });

  it("threads URL filters into the metrics requests and labels", async () => {
    mockMetricsFetch({ "/api/teams": [teamFixture] });
    renderWithClient(<TeamDashboardPage />, [
      `/teams?team=${teamFixture.id}&window=90&types=story,bug&xstates=canceled`,
    ]);

    await screen.findByText("Throughput (90d)");

    const urls = vi.mocked(fetch).mock.calls.map((call) => requestUrl(call[0]));
    const flowUrl = urls.find((url) => url.startsWith("/api/metrics?"));
    expect(flowUrl).toContain("window_days=90");
    expect(flowUrl).toContain("types=story");
    expect(flowUrl).toContain("types=bug");
    expect(flowUrl).toContain("exclude_states=canceled");
  });

  it("updates the URL when a filter changes", async () => {
    mockMetricsFetch({ "/api/teams": [teamFixture] });
    renderWithClient(<TeamDashboardPage />, [`/teams?team=${teamFixture.id}`]);
    await screen.findByText("Throughput (30d)");

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Analysis period" }));
    fireEvent.click(screen.getByText("Last 90 days"));

    await screen.findByText("Throughput (90d)");
  });

  it("syncs the selected team and refetches its dashboard", async () => {
    mockMetricsFetch({
      "/api/teams": [{ ...teamFixture, external_id: "lt1", source: "linear" }],
      "/api/connectors/linear/teams/": { ...syncJob, state: "running" },
      "/api/connectors/linear/jobs/": {
        ...syncJob,
        state: "succeeded",
        summary: { teams: 0, projects: 0, work_items: 1, events: 2, divergences: 0, deleted: 0 },
      },
    });
    renderPage(`/teams?team=${teamFixture.id}`);
    await screen.findByText("Throughput (30d)");
    const metricsCalls = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter((c) => requestUrl(c[0]) === `/api/metrics?team_id=${teamFixture.id}`)
        .length;
    const before = metricsCalls();

    fireEvent.click(screen.getByRole("button", { name: /Sync team/ }));

    const outcome = await screen.findByText("Updated 1 work item · 2 events");
    // On the sync row, above the team selector.
    expect(outcome.compareDocumentPosition(screen.getAllByRole("combobox")[0])).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await waitFor(() => expect(metricsCalls()).toBeGreaterThan(before));
  });

  it("does not carry one team's sync result over to another team", async () => {
    const other = { ...teamFixture, id: "44444444-4444-4444-4444-444444444444", name: "Mobile" };
    mockMetricsFetch({
      "/api/teams": [
        { ...teamFixture, external_id: "lt1", source: "linear" },
        { ...other, external_id: "lt2", source: "linear" },
      ],
      "/api/connectors/linear/teams/": { ...syncJob, state: "running" },
      "/api/connectors/linear/jobs/": {
        ...syncJob,
        state: "succeeded",
        summary: { teams: 0, projects: 0, work_items: 1, events: 2, divergences: 0, deleted: 0 },
      },
    });
    renderPage(`/teams?team=${teamFixture.id}`);
    fireEvent.click(await screen.findByRole("button", { name: /Sync team/ }));
    await screen.findByText("Updated 1 work item · 2 events");

    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByTitle("Mobile"));

    await waitFor(() =>
      expect(screen.queryByText("Updated 1 work item · 2 events")).not.toBeInTheDocument(),
    );
  });

  it("does not carry one team's sync error over to another team", async () => {
    const other = { ...teamFixture, id: "44444444-4444-4444-4444-444444444444", name: "Mobile" };
    mockMetricsFetch({
      "/api/teams": [
        { ...teamFixture, external_id: "lt1", source: "linear" },
        { ...other, external_id: "lt2", source: "linear" },
      ],
    });
    // mockMetricsFetch answers 200 only: route the sync POST to a 409 instead.
    const metrics = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, init) =>
      requestUrl(input).startsWith("/api/connectors/linear/teams/")
        ? Promise.resolve(jsonResponse({ detail: "Linear is not configured" }, 409))
        : metrics(input, init),
    );
    renderPage(`/teams?team=${teamFixture.id}`);
    fireEvent.click(await screen.findByRole("button", { name: /Sync team/ }));
    const error = await screen.findByText("Linear is not configured");
    // On the sync row, above the team selector.
    expect(error.compareDocumentPosition(screen.getAllByRole("combobox")[0])).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByTitle("Mobile"));

    await waitFor(() =>
      expect(screen.queryByText("Linear is not configured")).not.toBeInTheDocument(),
    );
  });

  it("offers no sync before a team is selected", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse([]));

    renderPage();

    await screen.findByText("Select a team to see its dashboard.");
    expect(screen.queryByRole("button", { name: /Sync team/ })).not.toBeInTheDocument();
  });

  it("places Sync team between the title and the team selector", async () => {
    mockMetricsFetch({ "/api/teams": [{ ...teamFixture, external_id: "lt1", source: "linear" }] });

    renderPage(`/teams?team=${teamFixture.id}`);

    const title = screen.getByRole("heading", { name: "Team Dashboard" });
    const sync = await screen.findByRole("button", { name: /Sync team/ });
    const teamSelect = screen.getAllByRole("combobox")[0];
    expect(title.compareDocumentPosition(sync)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(sync.compareDocumentPosition(teamSelect)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the auto-sync wait hint on the sync row, above the team selector", async () => {
    mockMetricsFetch({
      "/api/teams": [{ ...teamFixture, external_id: "lt1", source: "linear" }],
      "/api/connectors/linear": { configured: true, running: { id: "j", state: "running" } },
    });

    renderPage(`/teams?team=${teamFixture.id}`);

    const hint = await screen.findByText("A sync is running; Sync team shows its result.");
    const sync = screen.getByRole("button", { name: /Sync team/ });
    const teamSelect = screen.getAllByRole("combobox")[0];
    expect(sync.compareDocumentPosition(hint)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(hint.compareDocumentPosition(teamSelect)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("reserves the sync row while a deep-linked team loads", () => {
    // Teams never arrive: the page stays in its loading state.
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));

    renderPage(`/teams?team=${teamFixture.id}`);

    // The button's height, held so the selector doesn't jump down once teams load.
    const row = screen.getByRole("heading", { name: "Team Dashboard" }).nextElementSibling;
    expect(row).toHaveStyle({ minHeight: `${theme.getDesignToken().controlHeight}px` });
    expect(row).not.toContainElement(screen.getAllByRole("combobox")[0]);
  });

  it("leaves no sync row for a team id that isn't in the list", async () => {
    mockMetricsFetch({ "/api/teams": [teamFixture] });

    renderPage("/teams?team=55555555-5555-5555-5555-555555555555");

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Team Dashboard" }).nextElementSibling,
      ).toContainElement(screen.getAllByRole("combobox")[0]),
    );
  });
});
