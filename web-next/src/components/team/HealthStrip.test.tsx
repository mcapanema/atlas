import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { healthFixture } from "@/test/fixtures";
import { HealthStrip } from "./HealthStrip";

describe("HealthStrip", () => {
  it("shows band word and each component reason", () => {
    render(<HealthStrip health={healthFixture} period="Last 30 days" />);
    const overall = screen.getByRole("group", { name: "Overall health" });
    expect(within(overall).getByText("82")).toBeInTheDocument();
    expect(within(overall).getByText("Healthy")).toBeInTheDocument();
    expect(screen.getByText("Last 30 days")).toBeInTheDocument();
    const risk = screen.getByText("Risk").closest("li")!;
    expect(risk).toHaveTextContent("Warning");
    expect(risk).toHaveTextContent(
      "2 of 17 in-progress items are blocked or older than 85% of recent cycle times",
    );
    const predictability = screen.getByText("Predictability").closest("li")!;
    expect(predictability).toHaveTextContent("Healthy");
    expect(predictability).toHaveTextContent("cycle P85 of the 90 days before");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("says so when health is not scored", () => {
    render(<HealthStrip health={{ ...healthFixture, score: null, band: null }} period={null} />);
    expect(screen.getByText(/not scored yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("names a critical band", () => {
    render(
      <HealthStrip health={{ ...healthFixture, score: 20, band: "critical" }} period={null} />,
    );
    const overall = screen.getByRole("group", { name: "Overall health" });
    expect(within(overall).getByText("Critical")).toBeInTheDocument();
  });
});
