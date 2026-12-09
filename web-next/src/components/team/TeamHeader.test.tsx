import { act, fireEvent, screen, waitFor } from "@testing-library/react";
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

describe("TeamHeader actions", () => {
  it("header actions are one button style", () => {
    show([], vi.fn(), { types: ["bug"] }, "Alpha: 3 done");
    // Merged as Button merges them: border-border replaces the base border-transparent.
    const outline = cn(buttonVariants({ variant: "outline" })).split(/\s+/);
    for (const name of ["Copy summary", "Reset"]) {
      const classes = screen.getByRole("button", { name }).className.split(/\s+/);
      for (const c of outline) expect(classes).toContain(c);
    }
  });
});

describe("TeamHeader headline", () => {
  it("reserves three lines on a phone and two from md up, so the page does not shift", () => {
    show([]);
    const headline = screen.getByRole("heading", { level: 1 }).nextElementSibling;
    // At max-w-prose a desktop headline runs one or two lines: three left an empty band.
    expect(headline).toHaveClass("min-h-21", "md:min-h-14");
  });

  it("says what Reset clears", async () => {
    show([], vi.fn(), { types: ["bug"] });
    fireEvent.focus(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() =>
      expect(
        screen.getByText("Back to the last 30 days, all types and no excluded states."),
      ).toBeInTheDocument(),
    );
  });
});

describe("TeamHeader filters", () => {
  it("shows work item types capitalised", async () => {
    const onChange = show([]);
    fireEvent.click(screen.getByRole("button", { name: /^Work item types/ }));
    for (const name of ["Story", "Task", "Bug", "Spike", "Other"]) {
      expect(await screen.findByRole("menuitemcheckbox", { name })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bug" }));
    expect(onChange).toHaveBeenCalledWith({ types: ["bug"] });
  });

  it("offers no finished or canceled state to exclude", async () => {
    show(["To do", "In Progress", "Done", "Canceled"]);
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
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
  });

  it("keeps the filters inline on a wider screen", () => {
    show([]);
    expect(screen.getByRole("button", { name: /^Work item types/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Filters/ })).toBeNull();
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
