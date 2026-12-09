import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MetricsFilters } from "@/api/metrics";
import type { Team } from "@/api/teams";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { renderWithClient } from "@/test/render";
import { TeamHeader } from "./TeamHeader";

const team = { id: "t1", name: "Alpha" } as Team;

function show(
  states: string[],
  onFiltersChange = vi.fn(),
  filters: MetricsFilters = {},
  summary: string | null = null,
) {
  renderWithClient(
    <TeamHeader
      teams={[team]}
      team={team}
      filters={filters}
      states={states}
      headline={null}
      period={null}
      fresh={null}
      summary={summary}
      onTeamChange={vi.fn()}
      onFiltersChange={onFiltersChange}
    />,
  );
  return onFiltersChange;
}

/** The item filters live in a sheet behind the Filters button. */
async function openFilters() {
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  await screen.findByRole("button", { name: /^Work item types/ });
}

describe("TeamHeader actions", () => {
  it("header actions are one button style", async () => {
    show([], vi.fn(), { types: ["bug"] }, "Alpha: 3 done");
    // Merged as Button merges them: border-border replaces the base border-transparent.
    const outline = cn(buttonVariants({ variant: "outline" })).split(/\s+/);
    const expectOutline = (name: string) => {
      const classes = screen.getByRole("button", { name }).className.split(/\s+/);
      for (const c of outline) expect(classes).toContain(c);
    };
    expectOutline("Copy summary");
    expectOutline("Filters (1 on)");
    await openFilters();
    expectOutline("Reset filters");
  });
});

describe("TeamHeader headline", () => {
  it("reserves three lines on a phone and two from md up, so the page does not shift", () => {
    show([]);
    const headline = screen.getByRole("heading", { level: 1 }).nextElementSibling;
    // At max-w-prose a desktop headline runs one or two lines: three left an empty band.
    expect(headline).toHaveClass("min-h-21", "md:min-h-14");
  });

  it("Reset clears the item filters only: the period has its own control", async () => {
    const onChange = show([], vi.fn(), { windowDays: 7, types: ["bug"], excludeStates: ["Todo"] });
    fireEvent.click(screen.getByRole("button", { name: "Filters (2 on)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reset filters" }));
    expect(onChange).toHaveBeenCalledWith({ windowDays: 7 });
  });

  it("offers no Reset when no item filter is on, whatever the period", async () => {
    show([], vi.fn(), { windowDays: 7 });
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    await screen.findByRole("button", { name: /^Work item types/ });
    expect(screen.queryByRole("button", { name: "Reset filters" })).toBeNull();
  });

  it("holds the headline's place with two text lines while it loads", () => {
    renderWithClient(
      <TeamHeader
        teams={[team]}
        team={team}
        filters={{}}
        states={[]}
        headline="loading"
        period={null}
        fresh={null}
        summary={null}
        onTeamChange={vi.fn()}
        onFiltersChange={vi.fn()}
      />,
    );
    const busy = screen.getByRole("status", { name: "Loading the headline" });
    expect(busy.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(2);
  });

  it("links the risk to the figure it names", () => {
    renderWithClient(
      <TeamHeader
        teams={[team]}
        team={team}
        filters={{}}
        states={[]}
        headline={{ risk: "Blocked time up 72×.", rest: "", target: "blocked-time" }}
        period={null}
        fresh={null}
        summary={null}
        onTeamChange={vi.fn()}
        onFiltersChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: "Blocked time up 72×." })).toHaveAttribute(
      "href",
      "#blocked-time",
    );
  });

  it("is the team switcher, so the team name shows once", () => {
    show([]);
    const h1 = screen.getByRole("heading", { level: 1, name: "Alpha" });
    expect(h1).toContainElement(screen.getByRole("combobox", { name: "Team" }));
    expect(screen.getAllByText("Alpha")).toHaveLength(1);
  });
});

describe("TeamHeader filters", () => {
  it("shows work item types capitalised", async () => {
    const onChange = show([]);
    await openFilters();
    fireEvent.click(screen.getByRole("button", { name: /^Work item types/ }));
    for (const name of ["Story", "Task", "Bug", "Spike", "Other"]) {
      expect(await screen.findByRole("menuitemcheckbox", { name })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bug" }));
    expect(onChange).toHaveBeenCalledWith({ types: ["bug"] });
  });

  it("offers no finished or canceled state to exclude", async () => {
    show(["To do", "In Progress", "Done", "Canceled"]);
    await openFilters();
    fireEvent.click(screen.getByRole("button", { name: /^Excluded states/ }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "To do" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemcheckbox", { name: "In Progress" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Canceled" })).not.toBeInTheDocument();
  });
});

describe("TeamHeader copy summary", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function copy(writeText: ((t: string) => Promise<void>) | undefined) {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { clipboard: writeText ? { writeText } : undefined });
    show([], vi.fn(), {}, "the summary");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    });
  }

  it("hides the button without a summary", () => {
    show([]);
    expect(screen.queryByRole("button", { name: "Copy summary" })).not.toBeInTheDocument();
  });

  it("copies and confirms, then goes back", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await copy(writeText);
    expect(writeText).toHaveBeenCalledWith("the summary");
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    // Visible confirmation is the button's own label; the status is announced, not shown.
    expect(screen.getByRole("status")).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Copy summary" })).toBeInTheDocument();
  });

  it("says when it couldn't copy", async () => {
    await copy(vi.fn().mockRejectedValue(new Error("denied")));
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't copy");
    expect(screen.getByRole("button", { name: "Couldn't copy" })).toBeInTheDocument();
  });

  it("treats a missing clipboard as a failed copy", async () => {
    await copy(undefined);
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't copy");
  });
});

describe("TeamHeader refresh", () => {
  const header = (refreshing: boolean) =>
    renderWithClient(
      <TeamHeader
        teams={[team]}
        team={team}
        filters={{ windowDays: 90 }}
        states={[]}
        headline={null}
        period="Last 30 days · 5 Nov – 5 Dec 2026"
        fresh={null}
        summary="Alpha: 3 done"
        refreshing={refreshing}
        onTeamChange={vi.fn()}
        onFiltersChange={vi.fn()}
      />,
    );

  it("says the new period is loading, next to the period still on screen", () => {
    header(true);
    expect(screen.getByText("Updating to the new period…")).toHaveAttribute("aria-live", "polite");
  });

  it("hides Copy summary while the reading on screen is the old one", () => {
    header(true);
    expect(screen.queryByRole("button", { name: "Copy summary" })).toBeNull();
  });

  it("is quiet once the new reading lands", () => {
    header(false);
    expect(screen.queryByText(/Updating/)).toBeNull();
    expect(screen.getByRole("button", { name: "Copy summary" })).toBeInTheDocument();
  });
});

describe("TeamHeader on a phone", () => {
  afterEach(() => {
    window.innerWidth = 1024;
  });

  it("puts the item filters behind one Filters button that counts what is on", async () => {
    window.innerWidth = 390;
    show(["Todo", "Doing"], vi.fn(), { types: ["bug"], excludeStates: ["Todo"] });
    expect(screen.queryByRole("button", { name: /^Work item types/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filters (2 on)" }));
    expect(await screen.findByRole("button", { name: /^Work item types/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Excluded states/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
  });

  it("keeps the filters behind the same button on a wider screen", () => {
    show([]);
    expect(screen.queryByRole("button", { name: /^Work item types/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
  });
});

describe("TeamHeader team picker", () => {
  it("lists teams alphabetically, so a name is where the eye expects it", async () => {
    const teams = ["Support", "alpha ops", "Billing", "Zeta"].map(
      (name, i) => ({ id: `t${i}`, name }) as Team,
    );
    renderWithClient(
      <TeamHeader
        teams={teams}
        team={teams[0]}
        filters={{}}
        states={[]}
        headline={null}
        period={null}
        fresh={null}
        onTeamChange={vi.fn()}
        onFiltersChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Team" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["alpha ops", "Billing", "Support", "Zeta"]);
  });
});
