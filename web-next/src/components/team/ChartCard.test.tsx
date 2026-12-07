import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChartCard, ChartGroup } from "./ChartCard";

describe("ChartCard", () => {
  it("shows the window it covers as a chip beside, not inside, the title", () => {
    render(
      <ChartCard title="Bugs" window="30d" help={["h"]}>
        body
      </ChartCard>,
    );
    expect(screen.getByRole("heading", { name: "Bugs" })).toBeVisible();
    expect(screen.getByText("30d")).toBeVisible();
  });

  it("omits the chip without a window, and a group can be a link target", () => {
    render(
      <ChartGroup title="Evidence" id="evidence">
        <ChartCard title="Bugs" help={["h"]}>
          body
        </ChartCard>
      </ChartGroup>,
    );
    expect(screen.getByRole("region", { name: "Evidence" })).toHaveAttribute("id", "evidence");
    expect(screen.queryByText("30d")).toBeNull();
  });

  it("puts a group's description under its heading", () => {
    render(
      <ChartGroup title="Right now" description="As of today.">
        body
      </ChartGroup>,
    );
    expect(screen.getByText("As of today.")).toHaveClass("text-muted-foreground");
  });
});
