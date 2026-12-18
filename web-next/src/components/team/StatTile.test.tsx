import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Delta } from "@/lib/deltas";
import { StatTile } from "./StatTile";

function show(delta?: Delta) {
  return render(
    <StatTile
      label="Throughput"
      value="12"
      delta={delta}
      meaning="How much finishes."
      trend={<div>trend slot</div>}
    />,
  );
}

describe("StatTile", () => {
  it("shows label, value, meaning and trend in a labelled article", () => {
    show();
    const tile = screen.getByRole("article", { name: "Throughput" });
    expect(tile).toHaveTextContent("12");
    expect(screen.getByText("How much finishes.")).toBeInTheDocument();
    expect(screen.getByText("trend slot")).toBeInTheDocument();
  });

  it("has no info button of its own: its question's popover defines it", () => {
    show();
    expect(screen.queryByRole("button", { name: /^About / })).toBeNull();
  });

  it("is the anchor the headline links to", () => {
    show();
    const tile = screen.getByRole("article", { name: "Throughput" });
    expect(tile).toHaveAttribute("id", "throughput");
    expect(tile).toHaveClass("scroll-mt-16");
  });

  it.each([
    ["better", "text-status-healthy"],
    ["worse", "text-status-watch"],
    ["neutral", "text-muted-foreground"],
  ] as const)("tints a %s change", (tone, cls) => {
    show({ kind: "change", text: "+2 vs previous", tone });
    const word = tone === "neutral" ? " · neither better nor worse" : ` · ${tone}`;
    expect(screen.getByText(`+2 vs previous${word}`)).toHaveClass(cls);
  });

  it("spells the verdict visibly, with no sr-only span", () => {
    show({ kind: "change", text: "+2 vs previous", tone: "worse" });
    expect(screen.getByText("+2 vs previous · worse")).toBeInTheDocument();
    expect(screen.getByText("+2 vs previous · worse").querySelector(".sr-only")).toBeNull();
  });

  it("spells a better change visibly", () => {
    show({ kind: "change", text: "+2 vs previous", tone: "better" });
    expect(screen.getByText("+2 vs previous · better")).toBeInTheDocument();
  });

  it("says a neutral change is neither better nor worse, like every other change", () => {
    show({ kind: "change", text: "+2 vs previous", tone: "neutral" });
    expect(screen.getByText("+2 vs previous · neither better nor worse")).toBeInTheDocument();
  });

  it("mutes a same delta", () => {
    show({ kind: "same", text: "About the same" });
    expect(screen.getByText("About the same")).toHaveClass("text-muted-foreground");
  });

  it("says when there is nothing earlier", () => {
    show({ kind: "none" });
    expect(screen.getByText("No earlier data to compare")).toBeInTheDocument();
  });

  it("shows figures in place of the value", () => {
    render(<StatTile label="Lead time" figures={<div>pair slot</div>} meaning="m" />);
    expect(screen.getByRole("article", { name: "Lead time" })).toHaveTextContent("pair slot");
  });

  it("renders no delta row without a delta", () => {
    show();
    expect(screen.queryByText(/vs previous|About the same|No earlier/)).toBeNull();
  });
});
