import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Sparkline } from "./Sparkline";

const pts = [
  { t: 1, value: 3 },
  { t: 2, value: 5 },
];

describe("Sparkline", () => {
  it("is a labelled image at h-10", () => {
    render(<Sparkline points={pts} label="Trend" describe={(p) => String(p.value)} />);
    const img = screen.getByRole("img", { name: "Trend" });
    expect(img).toHaveClass("h-10");
  });

  it("renders nothing for a single point", () => {
    const { container } = render(
      <Sparkline points={pts.slice(0, 1)} label="Trend" describe={() => ""} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("strokes the line with the configured series colour", () => {
    const { container } = render(<Sparkline points={pts} label="Trend" describe={() => ""} />);
    expect(container.querySelector(".recharts-line-curve")).toHaveAttribute(
      "stroke",
      "var(--color-value)",
    );
  });

  it("marks only the latest point, in the accent colour", () => {
    const { container } = render(
      <Sparkline points={[...pts, { t: 3, value: 4 }]} label="Trend" describe={() => ""} />,
    );
    const dots = container.querySelectorAll("circle");
    expect(dots).toHaveLength(1);
    expect(dots[0]).toHaveAttribute("fill", "var(--chart-1)");
    expect(dots[0]).toHaveAttribute("r", "3");
  });
});
