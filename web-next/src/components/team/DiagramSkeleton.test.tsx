import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { DiagramSkeleton } from "./DiagramSkeleton";

it("draws the diagram's shape while it loads: a heading and a row of step cards", () => {
  render(<DiagramSkeleton />);
  const busy = screen.getByRole("status", { name: "Loading how work moves" });
  const steps = busy.querySelectorAll(".h-24[data-slot='skeleton']");
  expect(steps).toHaveLength(5);
  // Stacked on a phone, a row from sm up, as the diagram's own list.
  expect(steps[0].parentElement).toHaveClass("flex-col", "sm:flex-row");
});
