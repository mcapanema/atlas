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

  it("draws a second series when every point has one, each marking its latest point", () => {
    const { container } = render(
      <Sparkline
        points={[
          { t: 1, value: 3, value2: 6 },
          { t: 2, value: 4, value2: 9 },
        ]}
        label="Pair"
        describe={() => ""}
      />,
    );
    const lines = container.querySelectorAll(".recharts-line-curve");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toHaveAttribute("stroke", "var(--color-value2)");
    const fills = [...container.querySelectorAll("circle")].map((c) => c.getAttribute("fill"));
    expect(fills).toEqual(["var(--chart-1)", "var(--chart-2)"]);
  });
});
