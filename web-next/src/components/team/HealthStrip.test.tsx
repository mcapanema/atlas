import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { healthFixture } from "@/test/fixtures";
import { HealthStrip } from "./HealthStrip";

describe("HealthStrip", () => {
  it("shows band word and each component reason", () => {
    render(<HealthStrip health={healthFixture} days={30} />);
    const overall = screen.getByRole("group", { name: "Overall health" });
    expect(within(overall).getByText("82")).toBeInTheDocument();
    expect(within(overall).getByText("Healthy")).toBeInTheDocument();
    expect(screen.queryByText("Last 30 days")).not.toBeInTheDocument();
    const risk = screen.getByText("Risk").closest("li")!;
    expect(risk).toHaveTextContent("Warning");
    expect(risk).toHaveTextContent(
      "2 of 17 in-progress items are blocked or older than 85% of recent cycle times",
    );
    const predictability = screen.getByText("Predictability").closest("li")!;
    // A healthy component leaves its band word out: the bar and score carry it.
    expect(predictability).not.toHaveTextContent("Healthy");
    expect(predictability).toHaveTextContent("the P85 cycle time of the 90 days before");
    // The load reason reads like the diagram's, not as "WIP equals 1.4 weeks of throughput".
    expect(screen.getByText("Stability").closest("li")).toHaveTextContent(
      "About 1.4 weeks of work in progress at this pace",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("balances reason wrapping so no word is left alone on a line", () => {
    render(<HealthStrip health={healthFixture} days={30} />);
    const reason = screen.getByText(/efficiency 78%/);
    expect(reason).toHaveClass("text-pretty");
  });

  it("says health scores the period alone when the headline reports a change", () => {
    const { rerender } = render(
      <HealthStrip
        health={healthFixture}
        days={30}
        regression="Cycle time P85 up 93% (1m → 3m)"
        comparedWith="the previous 30 days"
      />,
    );
    expect(
      screen.getByText(
        "Scored on this period alone; against the previous 30 days, cycle time P85 up 93% (1m → 3m).",
      ),
    ).toBeInTheDocument();
    rerender(<HealthStrip health={healthFixture} days={30} regression={null} />);
    expect(screen.queryByText(/Scored on this period alone/)).not.toBeInTheDocument();
  });

  it("says so when health is not scored", () => {
    render(<HealthStrip health={{ ...healthFixture, score: null, band: null }} days={30} />);
    expect(screen.getByRole("heading", { name: "Health" })).toBeInTheDocument();
    expect(screen.getByText(/not scored yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("names a critical band", () => {
    render(<HealthStrip health={{ ...healthFixture, score: 20, band: "critical" }} days={30} />);
    const overall = screen.getByRole("group", { name: "Overall health" });
    expect(within(overall).getByText("Critical")).toBeInTheDocument();
  });

  it("shows the overall score's change vs the previous period", () => {
    render(
      <HealthStrip
        health={{ ...healthFixture, score: 88 }}
        previous={{ ...healthFixture, score: 94 }}
        days={30}
      />,
    );
    expect(screen.getByText("↓ 6 pts vs previous 30 days · worse")).toBeInTheDocument();
  });

  it("shows no change when either period is unscored", () => {
    const { rerender } = render(
      <HealthStrip health={healthFixture} previous={{ ...healthFixture, score: null }} days={30} />,
    );
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No earlier data/)).not.toBeInTheDocument();
    rerender(<HealthStrip health={healthFixture} days={30} />);
    expect(screen.queryByText(/vs previous/)).not.toBeInTheDocument();
  });

  it("names the flow component throughput within the period", () => {
    render(<HealthStrip health={healthFixture} days={30} />);
    expect(screen.getByText("Throughput within the period")).toBeInTheDocument();
  });

  it("lays components out in as many columns as there are", () => {
    const four = { ...healthFixture, components: healthFixture.components.slice(0, 4) };
    render(<HealthStrip health={four} days={30} />);
    expect(screen.getAllByRole("list")[0]).toHaveClass("xl:grid-cols-4");
  });

  const NOT_SCORED =
    "Health doesn't score whether the backlog shrinks, and in this period it isn't.";

  it("names the backlog trend it doesn't score", () => {
    render(<HealthStrip health={healthFixture} days={30} clears={false} />);
    expect(screen.getByText(NOT_SCORED)).toBeInTheDocument();
  });

  it("stays quiet when the backlog shrinks or is unknown", () => {
    const { rerender } = render(<HealthStrip health={healthFixture} days={30} clears />);
    expect(screen.queryByText(NOT_SCORED)).not.toBeInTheDocument();
    rerender(<HealthStrip health={healthFixture} days={30} clears={null} />);
    expect(screen.queryByText(NOT_SCORED)).not.toBeInTheDocument();
    rerender(<HealthStrip health={healthFixture} days={30} />);
    expect(screen.queryByText(NOT_SCORED)).not.toBeInTheDocument();
  });

  it("unscored health shows no backlog line", () => {
    render(
      <HealthStrip
        health={{ ...healthFixture, score: null, band: null }}
        days={30}
        clears={false}
      />,
    );
    expect(screen.queryByText(NOT_SCORED)).not.toBeInTheDocument();
  });
});
