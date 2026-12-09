import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PercentilePair } from "./PercentilePair";

describe("PercentilePair", () => {
  it("reads the same change as About the same, muted", () => {
    render(
      <PercentilePair
        swatch={false}
        pair={[
          { name: "P50", value: "3d", delta: { kind: "same", text: "About the same as before" } },
          {
            name: "P85",
            value: "7d",
            delta: { kind: "change", text: "↑ 9% vs x", tone: "neutral" },
          },
        ]}
      />,
    );
    expect(screen.getByText("About the same")).toHaveClass("text-muted-foreground");
    expect(screen.getByText("↑ 9%")).toHaveTextContent(/^↑ 9%$/);
  });

  it("spells the compact verdict visibly", () => {
    const { container } = render(
      <PercentilePair
        swatch={false}
        pair={[
          {
            name: "P50",
            value: "3d",
            delta: { kind: "change", text: "↓ 25% vs x", tone: "better" },
          },
          {
            name: "P85",
            value: "7d",
            delta: { kind: "change", text: "↑ 40% vs x", tone: "worse" },
          },
        ]}
      />,
    );
    expect(screen.getByText("↓ 25% · better")).toBeInTheDocument();
    expect(screen.getByText("↑ 40% · worse")).toBeInTheDocument();
    expect(container.querySelector(".sr-only")).toBeNull();
  });

  it("says once that there is nothing earlier", () => {
    render(
      <PercentilePair
        swatch
        pair={[
          { name: "P50", value: "3d", delta: { kind: "none" } },
          { name: "P85", value: "7d", delta: { kind: "none" } },
        ]}
      />,
    );
    expect(screen.getAllByText("No earlier data to compare")).toHaveLength(1);
    // P85 is teal, not ochre: ochre read as the amber "worse" status.
    expect(document.querySelector(".bg-chart-2")).not.toBeNull();
    expect(document.querySelector(".bg-chart-3")).toBeNull();
  });
});
