import { describe, expect, it } from "vitest";

import type { Forecast } from "../api/forecasts";
import type { FlowMetrics, StateTimes } from "../api/metrics";
import type { ForecastAccuracy } from "../api/snapshots";
import { flowEfficiencyReading, forecastConfidence, freshness } from "./readings";

const now = new Date("2026-12-05T15:00:00Z");

describe("freshness", () => {
  it("flags data older than 24 hours", () => {
    expect(freshness("2026-12-02T10:00:00Z", now)).toEqual({
      label: "Synced 2 Dec 10:00",
      stale: true,
    });
  });
  it("shows the clock time for same-day data", () => {
    expect(freshness("2026-12-05T14:02:00Z", now)).toEqual({ label: "Synced 14:02", stale: false });
  });
  it("is null without data or with an unparseable date", () => {
    expect(freshness(null, now)).toBeNull();
    expect(freshness("not a date", now)).toBeNull();
  });
  it("clamps a future timestamp (clock skew) to just now, never stale", () => {
    expect(freshness("2026-12-06T09:00:00Z", now)).toEqual({
      label: "Synced just now",
      stale: false,
    });
  });
  it("names yesterday by calendar day across midnight", () => {
    const early = new Date("2026-12-05T01:00:00Z");
    expect(freshness("2026-12-04T23:00:00Z", early)).toEqual({
      label: "Synced yesterday 23:00",
      stale: false,
    });
  });
  it("names the date from two days back, so a clock time is never ambiguous", () => {
    expect(freshness("2026-12-03T14:00:00Z", now)?.label).toBe("Synced 3 Dec 14:00");
  });
});

const states = (wait: boolean) =>
  ({
    states: [
      { state: "A", wait_state: false },
      { state: "B", wait_state: wait },
    ],
  }) as StateTimes;

describe("flowEfficiencyReading", () => {
  it("is not-measured when no state is a wait state", () => {
    expect(flowEfficiencyReading({ flow_efficiency: 0.4 } as FlowMetrics, states(false))).toEqual({
      kind: "not-measured",
      reason: "no-wait-states",
    });
  });
  it("is measured when a wait state exists", () => {
    expect(flowEfficiencyReading({ flow_efficiency: 0.4 } as FlowMetrics, states(true))).toEqual({
      kind: "measured",
      value: 0.4,
    });
  });
  it("is not-measured when nothing was measured", () => {
    expect(flowEfficiencyReading({ flow_efficiency: null } as FlowMetrics, states(true)).kind).toBe(
      "not-measured",
    );
  });
});

const fc = (last: string | null) => ({ last_completed_at: last }) as Forecast;
const acc = (evaluated: number) => ({ evaluated }) as ForecastAccuracy;

describe("forecastConfidence", () => {
  it("is ok with enough evaluated forecasts and recent completions", () => {
    expect(forecastConfidence(fc("2026-12-01T00:00:00Z"), acc(5), now)).toEqual({ level: "ok" });
    expect(forecastConfidence(fc("2026-12-01T00:00:00Z"), undefined, now)).toEqual({ level: "ok" });
  });
  it("is low with fewer than 5 evaluated forecasts", () => {
    expect(forecastConfidence(fc("2026-12-01T00:00:00Z"), acc(4), now)).toEqual({
      level: "low",
      reasons: ["few-evaluated"],
    });
  });
  it("is low when last completion is over 21 days old", () => {
    expect(forecastConfidence(fc("2026-11-01T00:00:00Z"), acc(9), now)).toEqual({
      level: "low",
      reasons: ["stale-throughput"],
    });
  });
  it("is low with no completions at all", () => {
    expect(forecastConfidence(fc(null), acc(9), now)).toEqual({
      level: "low",
      reasons: ["no-completions"],
    });
  });
});
