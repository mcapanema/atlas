import { describe, expect, it } from "vitest";

import type { DeliveryHealth } from "../api/metrics";
import { teamHeadline } from "./headline";
import type { TeamSystem } from "./teamSystem";

const sys = (o: Partial<TeamSystem>): TeamSystem => ({
  arrivalsPerWeek: 5,
  completionsPerWeek: 5,
  loadWeeks: null,
  bugShare: null,
  stages: [],
  bottleneck: null,
  split: null,
  forecastP85: null,
  forecastRemaining: null,
  wip: 0,
  forecastBasisDays: null,
  ...o,
});
const healthy = { band: "healthy", score: 96.8 } as DeliveryHealth;

describe("teamHeadline", () => {
  it("names the bottleneck for a healthy team", () => {
    expect(teamHeadline(sys({ bottleneck: "In Review" }), healthy)).toBe(
      "Healthy (97) — watch the In Review queue.",
    );
  });
  it("names the bottleneck as the constraint without a healthy band", () => {
    expect(teamHeadline(sys({ bottleneck: "In Review" }), undefined)).toBe(
      "In Review is the constraint and it sets the forecast.",
    );
  });
  it("flags arrivals exceeding completions", () => {
    expect(teamHeadline(sys({ arrivalsPerWeek: 8, bottleneck: "In Review" }), healthy)).toBe(
      "Arrivals exceed completions, and In Review is the constraint.",
    );
    expect(teamHeadline(sys({ arrivalsPerWeek: 8 }), undefined)).toBe(
      "Arrivals exceed completions.",
    );
  });
  it("without a bottleneck says flow is steady", () => {
    expect(teamHeadline(sys({}), healthy)).toBe("Flow is steady.");
  });
});
