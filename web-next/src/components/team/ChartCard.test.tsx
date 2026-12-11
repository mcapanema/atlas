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

  it("sizes a level-3 card title like a group's h3", () => {
    render(
      <ChartCard title="Bugs" help={["h"]}>
        body
      </ChartCard>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Bugs" })).toHaveClass("text-base");
  });

  it("gives a group the same definition button and window chip as a card", () => {
    render(
      <ChartGroup title="Bugs" level={3} help={["What bugs are."]} window="30d">
        body
      </ChartGroup>,
    );
    expect(screen.getByRole("button", { name: "About Bugs" })).toBeVisible();
    expect(screen.getByText("30d")).toBeVisible();
  });

  it("drops the info button when its help is only the line already under the title", () => {
    render(
      <ChartCard
        title="Throughput"
        help={["Items finished each week."]}
        description="Items finished each week."
      >
        body
      </ChartCard>,
    );
    expect(screen.getByText("Items finished each week.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "About Throughput" })).toBeNull();
  });
});
