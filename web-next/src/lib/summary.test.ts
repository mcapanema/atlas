import { describe, expect, it } from "vitest";

import { teamSummary } from "./summary";

const base = {
  team: "Faturamento & Glosa",
  period: "8 Sep – 7 Dec 2026",
  headline: "Lead time P85 up 60% (7d → 11d) on the previous 90 days.",
};

describe("teamSummary", () => {
  it("writes a paste-ready summary", () => {
    expect(
      teamSummary({
        ...base,
        health: { score: 95, band: "healthy" },
        forecastP85: "12 Jan 2027",
      }),
    ).toBe(
      "Faturamento & Glosa, 8 Sep – 7 Dec 2026\nLead time P85 up 60% (7d → 11d) on the previous 90 days.\nHealth: 95 (healthy)\nForecast P85: 12 Jan 2027",
    );
  });

  it("leaves out what isn't known", () => {
    expect(teamSummary({ ...base, health: null, forecastP85: null })).toBe(
      "Faturamento & Glosa, 8 Sep – 7 Dec 2026\nLead time P85 up 60% (7d → 11d) on the previous 90 days.",
    );
  });
});
