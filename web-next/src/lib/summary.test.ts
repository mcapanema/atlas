import { describe, expect, it } from "vitest";

import { pageSummary, teamSummary } from "./summary";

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

describe("teamSummary forecast caveat", () => {
  const known = { ...base, health: null, forecastP85: "13 Jan 2027" };

  it("says it won't clear when the backlog isn't shrinking", () => {
    expect(teamSummary({ ...known, forecastClears: false }).split("\n")[2]).toBe(
      "Forecast P85: won't clear at this pace (13 Jan 2027 only if nothing new arrives)",
    );
  });

  it.each([true, null, undefined])("keeps the bare date when clears is %s", (forecastClears) => {
    expect(teamSummary({ ...known, forecastClears }).split("\n")[2]).toBe(
      "Forecast P85: 13 Jan 2027",
    );
  });
});

describe("pageSummary", () => {
  const input = {
    team: "Alpha",
    period: "8 Sep – 7 Dec 2026",
    headline: { risk: "Lead time P85 up 60%", rest: "on the previous 90 days." },
    health: { score: 95, band: "healthy" },
    forecast: { completion: { p85_date: "2027-01-12" } },
    clears: true,
  };

  it("is null until a headline exists", () => {
    expect(pageSummary({ ...input, headline: null })).toBeNull();
  });

  it("joins the risk and the rest, and formats the forecast", () => {
    expect(pageSummary(input)).toBe(
      "Alpha, 8 Sep – 7 Dec 2026\nLead time P85 up 60% on the previous 90 days.\nHealth: 95 (healthy)\nForecast P85: 12 Jan 2027",
    );
  });

  it("drops an unscored health and a missing forecast, and a missing period", () => {
    const headline = { risk: null, rest: "Steady." };
    const health = { score: null, band: null };
    expect(pageSummary({ ...input, headline, health, forecast: undefined, period: null })).toBe(
      "Alpha\nSteady.",
    );
    expect(pageSummary({ ...input, health: undefined })).not.toContain("Health");
  });
});
