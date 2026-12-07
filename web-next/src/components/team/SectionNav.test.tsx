import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SectionNav } from "./SectionNav";

describe("SectionNav", () => {
  it("sticks to the top with an opaque background so it stays in reach", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(nav).toHaveClass("sticky", "top-0", "z-10", "bg-background");
  });
});
