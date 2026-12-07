import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Team } from "@/api/teams";
import { renderWithClient } from "@/test/render";
import { TeamHeader } from "./TeamHeader";

const team = { id: "t1", name: "Alpha" } as Team;

function show(states: string[], onFiltersChange = vi.fn()) {
  renderWithClient(
    <TeamHeader
      teams={[team]}
      team={team}
      filters={{}}
      states={states}
      headline={null}
      period={null}
      fresh={null}
      onTeamChange={vi.fn()}
      onFiltersChange={onFiltersChange}
    />,
  );
  return onFiltersChange;
}

describe("TeamHeader headline", () => {
  it("reserves two lines so the page below does not shift when it arrives", () => {
    show([]);
    const headline = screen.getByRole("heading", { level: 1 }).nextElementSibling;
    expect(headline).toHaveClass("min-h-14");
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
