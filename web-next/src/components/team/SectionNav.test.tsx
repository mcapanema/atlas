import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SectionNav } from "./SectionNav";

describe("SectionNav", () => {
  it("sticks to the top with an opaque background so it stays in reach", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(nav).toHaveClass("sticky", "top-0", "z-10", "bg-background");
  });

  it("stays one row on phones (scrolls sideways) and wraps from sm up", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    const list = screen.getByRole("list");
    expect(list).toHaveClass("flex-nowrap", "overflow-x-auto", "sm:flex-wrap");
    expect(screen.getByRole("listitem")).toHaveClass("shrink-0");
    expect(screen.getByRole("link")).toHaveClass("min-h-11");
  });
});
