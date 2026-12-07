import { describe, expect, it } from "vitest";

import type { DeliveryHealth, FlowMetrics } from "../api/metrics";
import { teamHeadline, worstRegression } from "./headline";
import type { TeamSystem } from "./teamSystem";

const sys = (o: Partial<TeamSystem>): TeamSystem => ({
  arrivalsPerWeek: 3,
  completionsPerWeek: 5,
  bugShare: null,
  bugSpike: null,
  stages: [],
  bottleneck: null,
  split: null,
  forecastP85: null,
  forecastRemaining: null,
  wip: 0,
  forecastBasisDays: null,
  minSample: 5,
  ...o,
});
const healthy = { band: "healthy", score: 96.8 } as DeliveryHealth;
const calm = { regression: null, bugSpike: null, comparedWith: "the previous 30 days" };
const worse = { ...calm, regression: "Lead time P50 up 80%" };

describe("teamHeadline", () => {
  it("no completions while work arrives leads with a growing backlog", () => {
    const stuck = sys({ arrivalsPerWeek: 3, completionsPerWeek: 0, forecastRemaining: 40 });
    expect(teamHeadline(stuck, undefined, calm).risk).toBe(
      "The backlog is growing: arrivals outpace completions.",
    );
  });
  it("names the bottleneck for a healthy team", () => {
    expect(teamHeadline(sys({ bottleneck: "In Review" }), healthy, calm)).toEqual({
      risk: null,
      rest: "Healthy (97), watch the In Review queue.",
    });
  });
  it("names the bottleneck as the constraint without a healthy band", () => {
    expect(teamHeadline(sys({ bottleneck: "In Review" }), undefined, calm).rest).toBe(
      "In Review is the constraint and it sets the forecast.",
    );
  });
  it("leads with a flat backlog", () => {
    const flat = sys({
      arrivalsPerWeek: 5,
      completionsPerWeek: 5.2,
      forecastRemaining: 40,
      bottleneck: "In Review",
    });
    expect(teamHeadline(flat, healthy, worse)).toEqual({
      risk: "The backlog isn't shrinking: arrivals keep pace with completions.",
      rest: "Health scores 97 but doesn't score the backlog trend; In Review holds the most in-progress time.",
    });
    expect(teamHeadline({ ...flat, bottleneck: null }, healthy, worse).rest).toBe(
      "Health scores 97 but doesn't score the backlog trend.",
    );
  });
  it("leads with a growing backlog", () => {
    const grow = sys({ arrivalsPerWeek: 8, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(grow, undefined, worse)).toEqual({
      risk: "The backlog is growing: arrivals outpace completions.",
      rest: "",
    });
  });
  it("adds a bug spike after the backlog", () => {
    const spike = "Bug inflow in the period's last week was 4× the earlier weeks' average";
    const flat = sys({ arrivalsPerWeek: 5, completionsPerWeek: 5.2, forecastRemaining: 40 });
    expect(teamHeadline(flat, healthy, { ...worse, bugSpike: spike }).risk).toBe(
      "The backlog isn't shrinking: arrivals keep pace with completions; bug inflow in the period's last week was 4× the earlier weeks' average.",
    );
  });
  it("nothing remaining is no backlog story", () => {
    const regression = { ...calm, regression: "Lead time P85 up 100% (7d → 14d)" };
    const expected = "Lead time P85 up 100% (7d → 14d) vs the previous 30 days.";
    const done = sys({ arrivalsPerWeek: 8, completionsPerWeek: 5, forecastRemaining: 0 });
    expect(teamHeadline(done, healthy, regression).risk).toBe(expected);
    const unknown = sys({ arrivalsPerWeek: null, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(unknown, healthy, regression).risk).toBe(expected);
  });
  it("a shrinking backlog doesn't lead", () => {
    const shrink = sys({ arrivalsPerWeek: 3, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(shrink, healthy, calm).risk).toBeNull();
  });
  it("without a bottleneck says flow is steady", () => {
    expect(teamHeadline(sys({}), healthy, calm)).toEqual({ risk: null, rest: "Flow is steady." });
  });
  it("leads with the worst regression and names the comparison", () => {
    expect(teamHeadline(sys({ bottleneck: "In Review" }), healthy, worse)).toEqual({
      risk: "Lead time P50 up 80% vs the previous 30 days.",
      rest: "Health still scores 97; In Review holds the most in-progress time.",
    });
  });
  it("never says Healthy while something got worse", () => {
    const { risk, rest } = teamHeadline(sys({ bottleneck: "In Review" }), healthy, worse);
    expect(`${risk} ${rest}`).not.toContain("Healthy");
  });
  it("joins a regression and a bug spike in one risk sentence", () => {
    const spike = "Bug inflow in the period's last week was 4× the earlier weeks' average";
    expect(teamHeadline(sys({}), healthy, { ...worse, bugSpike: spike }).risk).toBe(
      "Lead time P50 up 80% vs the previous 30 days; bug inflow in the period's last week was 4× the earlier weeks' average.",
    );
    expect(teamHeadline(sys({}), healthy, { ...calm, bugSpike: spike }).risk).toBe(`${spike}.`);
  });
  it("names the split when nothing got worse", () => {
    const split = sys({ split: ["In Progress", "In Review"] });
    expect(teamHeadline(split, healthy, calm)).toEqual({
      risk: null,
      rest: "Healthy (97), In Progress and In Review split the in-progress time.",
    });
    expect(teamHeadline(split, undefined, calm).rest).toBe(
      "In Progress and In Review split the in-progress time.",
    );
  });
  it("says the time splits when there is no single bottleneck", () => {
    expect(teamHeadline(sys({ split: ["In Progress", "In Review"] }), healthy, worse).rest).toBe(
      "Health still scores 97; In Progress and In Review split the in-progress time.",
    );
  });
  it("keeps health out of the risk headline unless healthy", () => {
    const warn = { band: "warning", score: 60 } as DeliveryHealth;
    const split = sys({ split: ["In Progress", "In Review"] });
    expect(teamHeadline(split, warn, worse).rest).toBe(
      "In Progress and In Review split the in-progress time.",
    );
    expect(
      teamHeadline(split, { band: "healthy", score: null } as DeliveryHealth, worse).rest,
    ).toBe("In Progress and In Review split the in-progress time.");
    expect(teamHeadline(sys({}), healthy, worse).rest).toBe("Health still scores 97.");
  });
});

const DAY = 86_400;
const HOUR = 3_600;
const stats = (p50: number, p85: number) => ({
  p50_seconds: p50,
  p75_seconds: p85,
  p85_seconds: p85,
  p95_seconds: p85,
  mean_seconds: p50,
});
const metrics = (o: {
  lead50?: number;
  lead85?: number;
  cycle85?: number;
  completed?: number;
  queue50?: number | null;
  noLead?: boolean;
}) =>
  ({
    completed: o.completed ?? 100,
    lead_time: o.noLead ? null : stats(o.lead50 ?? 100, o.lead85 ?? 200),
    cycle_time: stats(50, o.cycle85 ?? 100),
    queue_time: o.queue50 === null ? null : stats(o.queue50 ?? 100, 100),
  }) as unknown as FlowMetrics;

describe("worstRegression", () => {
  it("ignores regressions resting on fewer than 10 completions", () => {
    expect(
      worstRegression(metrics({ completed: 3, lead85: 800 }), metrics({ completed: 2 })),
    ).toBeNull();
    expect(
      worstRegression(metrics({ completed: 10, lead85: 800 }), metrics({ completed: 10 })),
    ).toBe("Lead time P85 up 300% (3m → 13m)");
    expect(
      worstRegression(metrics({ completed: 9, lead85: 800 }), metrics({ completed: 10 })),
    ).toBeNull();
  });
  it("ignores regressions when the previous period finished nothing", () => {
    expect(worstRegression(metrics({ lead50: 100 }), metrics({ completed: 0 }))).toBeNull();
    expect(worstRegression(metrics({}), undefined)).toBeNull();
  });
  it("picks the largest worsening at or above 25%", () => {
    expect(worstRegression(metrics({ lead50: 180, cycle85: 195 }), metrics({}))).toBe(
      "Cycle time P85 up 95% (1m → 3m)",
    );
  });
  it("ranks queue time with lead and cycle time", () => {
    expect(worstRegression(metrics({ queue50: 551, cycle85: 193 }), metrics({}))).toBe(
      "Queue time P50 up 451% (1m → 9m)",
    );
  });
  it("ranks queue time only when both periods have it", () => {
    expect(
      worstRegression(metrics({ queue50: 551, cycle85: 193 }), metrics({ queue50: null })),
    ).toBe("Cycle time P85 up 93% (1m → 3m)");
  });
  it("skips queue time when this period has none", () => {
    expect(
      worstRegression(metrics({ queue50: null, cycle85: 193 }), metrics({ queue50: 100 })),
    ).toBe("Cycle time P85 up 93% (1m → 3m)");
  });
  it("is null when everything moved under 25%", () => {
    expect(worstRegression(metrics({ lead50: 120, lead85: 220 }), metrics({}))).toBeNull();
  });
  it("reports throughput falling", () => {
    expect(worstRegression(metrics({ completed: 70 }), metrics({}))).toBe(
      "Throughput down 30% (100 → 70)",
    );
  });
  it("gives the before and after values with the change", () => {
    expect(worstRegression(metrics({ queue50: 82_800 }), metrics({ queue50: 14_400 }))).toBe(
      "Queue time P50 up 475% (4h → 23h)",
    );
  });
  it("a small queue-time rise doesn't outrank lead time", () => {
    const prev = metrics({
      lead50: 3 * DAY,
      lead85: 7 * DAY,
      queue50: 4 * HOUR + 19 * 60,
      completed: 30,
    });
    const now = metrics({ lead50: 3 * DAY, lead85: 14 * DAY, queue50: DAY, completed: 30 });
    expect(worstRegression(now, prev)).toBe("Lead time P85 up 100% (7d → 14d)");
  });
  it("a fast team's regression still leads", () => {
    const prev = metrics({ lead85: 8 * HOUR, queue50: HOUR });
    const now = metrics({ lead85: 16 * HOUR, queue50: 3 * HOUR });
    expect(worstRegression(now, prev)).toBe("Lead time P85 up 100% (8h → 16h)");
  });
  it("no lead time skips the floor", () => {
    const prev = metrics({ noLead: true, queue50: 4 * HOUR });
    const now = metrics({ noLead: true, queue50: DAY });
    expect(worstRegression(now, prev)).toBe("Queue time P50 up 500% (4h → 1d)");
  });
});
