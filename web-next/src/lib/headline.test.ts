import { describe, expect, it } from "vitest";

import type { DeliveryHealth, FlowMetrics } from "../api/metrics";
import { teamHeadline, worstRegression } from "./headline";
import type { StageReading, TeamSystem } from "./teamSystem";

const sys = (o: Partial<TeamSystem>): TeamSystem => ({
  arrivalsPerWeek: 3,
  completionsPerWeek: 5,
  finishedPerWeek: 5,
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
const stg = (state: string, medianSeconds: number, items: number): StageReading => ({
  state,
  wip: 0,
  medianSeconds,
  share: 0,
  isWait: false,
  isBottleneck: false,
  items,
});
const slow = [stg("In Review", 18 * 3600, 40), stg("Waiting for Deploy", 44 * 3600, 12)];
const CLAUSE = "Waiting for Deploy holds items longest, 1d 20h typical.";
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
  it("calm headline names the slowest stage", () => {
    expect(teamHeadline(sys({ stages: slow }), healthy, calm)).toEqual({
      risk: null,
      rest: `Healthy (97). ${CLAUSE}`,
    });
  });
  it("says 'among stages with enough items' when a thinner stage ran longer", () => {
    const thin = sys({ stages: [...slow, stg("Blocked", 44 * 86400, 1)] });
    expect(teamHeadline(thin, undefined, calm).rest).toBe(
      "Waiting for Deploy holds items longest among stages with enough items, 1d 20h typical.",
    );
  });
  it("calm headline without a healthy band is the clause alone", () => {
    expect(teamHeadline(sys({ stages: slow }), undefined, calm).rest).toBe(CLAUSE);
  });
  it("calm and healthy without a qualifying stage says only the score", () => {
    const few = sys({ stages: [stg("Blocked", 9999, 1)] });
    expect(teamHeadline(few, healthy, calm).rest).toBe("Healthy (97).");
  });
  it("leads with a flat backlog", () => {
    const flat = sys({
      arrivalsPerWeek: 5,
      completionsPerWeek: 5.2,
      forecastRemaining: 40,
      stages: slow,
    });
    expect(teamHeadline(flat, healthy, worse)).toEqual({
      risk: "The backlog isn't shrinking: arrivals keep pace with completions.",
      rest: `Health scores 97 but doesn't score the backlog trend; ${CLAUSE}`,
      target: "forecast",
    });
  });
  it("no qualifying stage leaves the clause out", () => {
    const flat = sys({
      arrivalsPerWeek: 5,
      completionsPerWeek: 5.2,
      forecastRemaining: 40,
      stages: [stg("Blocked", 9999, 1)],
    });
    expect(teamHeadline(flat, healthy, worse).rest).toBe(
      "Health scores 97 but doesn't score the backlog trend.",
    );
  });
  it("risk rest ends with the slowest stage", () => {
    expect(teamHeadline(sys({ stages: slow }), healthy, worse).rest).toBe(
      `Health still scores 97; ${CLAUSE}`,
    );
  });
  it("leads with a growing backlog", () => {
    const grow = sys({ arrivalsPerWeek: 8, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(grow, undefined, worse)).toEqual({
      risk: "The backlog is growing: arrivals outpace completions.",
      rest: "",
      target: "forecast",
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
  it("points the risk at the figure it names", () => {
    const shrink = sys({ arrivalsPerWeek: 3, completionsPerWeek: 5, forecastRemaining: 40 });
    const at = (regression: string) =>
      teamHeadline(shrink, healthy, { ...calm, regression }).target;
    expect(at("Blocked time up 72× (1h → 3d)")).toBe("blocked-time");
    expect(at("Lead time P85 up 100% (7d → 14d)")).toBe("lead-time");
    expect(at("Throughput down 40% (20 → 12)")).toBe("throughput");
    const grow = sys({ arrivalsPerWeek: 8, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(grow, healthy, calm).target).toBe("forecast");
    expect(teamHeadline(shrink, healthy, calm).target).toBeUndefined();
  });
  it("a shrinking backlog doesn't lead", () => {
    const shrink = sys({ arrivalsPerWeek: 3, completionsPerWeek: 5, forecastRemaining: 40 });
    expect(teamHeadline(shrink, healthy, calm).risk).toBeNull();
  });
  it("a team with nothing finished and nothing in progress does not read as steady", () => {
    expect(
      teamHeadline(sys({ completionsPerWeek: 0, arrivalsPerWeek: 0, wip: 0 }), undefined, calm),
    ).toEqual({
      risk: "No work finished or in progress in this period.",
      rest: "Check the team's connector, or pick a longer period.",
    });
    expect(
      teamHeadline(
        sys({ arrivalsPerWeek: null, completionsPerWeek: null, wip: 0 }),
        undefined,
        calm,
      ).risk,
    ).toBe("No work finished or in progress in this period.");
  });
  it("work in progress or arriving with nothing finished yet is still activity", () => {
    const silent = "No work finished or in progress in this period.";
    const started = sys({ arrivalsPerWeek: 0, completionsPerWeek: 0, wip: 3 });
    expect(teamHeadline(started, undefined, calm).risk).not.toBe(silent);
    const arriving = sys({ arrivalsPerWeek: 4, completionsPerWeek: 0, wip: 0 });
    expect(teamHeadline(arriving, undefined, calm).risk).not.toBe(silent);
  });
  it("without a stage says flow is steady", () => {
    expect(teamHeadline(sys({}), undefined, calm)).toEqual({ risk: null, rest: "Flow is steady." });
  });
  it("leads with the worst regression and names the comparison", () => {
    expect(teamHeadline(sys({ stages: slow }), healthy, worse)).toEqual({
      risk: "Lead time P50 up 80% vs the previous 30 days.",
      rest: `Health still scores 97; ${CLAUSE}`,
      target: "lead-time",
    });
  });
  it("never says Healthy while something got worse", () => {
    const { risk, rest } = teamHeadline(sys({ stages: slow }), healthy, worse);
    expect(`${risk} ${rest}`).not.toContain("Healthy");
  });
  it("joins a regression and a bug spike in one risk sentence", () => {
    const spike = "Bug inflow in the period's last week was 4× the earlier weeks' average";
    expect(teamHeadline(sys({}), healthy, { ...worse, bugSpike: spike }).risk).toBe(
      "Lead time P50 up 80% vs the previous 30 days; bug inflow in the period's last week was 4× the earlier weeks' average.",
    );
    expect(teamHeadline(sys({}), healthy, { ...calm, bugSpike: spike }).risk).toBe(`${spike}.`);
  });
  it("keeps health out of the risk headline unless healthy", () => {
    const warn = { band: "warning", score: 60 } as DeliveryHealth;
    const some = sys({ stages: slow });
    expect(teamHeadline(some, warn, worse).rest).toBe(CLAUSE);
    expect(teamHeadline(some, { band: "healthy", score: null } as DeliveryHealth, worse).rest).toBe(
      CLAUSE,
    );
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
  blocked?: number;
  noLead?: boolean;
}) =>
  ({
    completed: o.completed ?? 100,
    blocked_seconds: o.blocked ?? 0,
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
    ).toBe("Lead time P85 up 4× (3m → 13m)");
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
      "Queue time P50 up 5.5× (1m → 9m)",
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
      "Queue time P50 up 5.8× (4h → 23h)",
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
    expect(worstRegression(now, prev)).toBe("Queue time P50 up 6× (4h → 1d)");
  });
  it("ranks blocked time, with the same floor as the durations", () => {
    const prev = metrics({ lead85: 2 * DAY, blocked: HOUR });
    expect(worstRegression(metrics({ lead85: 2 * DAY, blocked: 3 * DAY }), prev)).toBe(
      "Blocked time rose from 1h to 3d",
    );
    // Under a quarter of the lead-time P85 added: noise, however large the multiple.
    expect(worstRegression(metrics({ lead85: 2 * DAY, blocked: 6 * HOUR }), prev)).toBeNull();
  });
  it("says a rise from a tiny base in absolute terms: 72× from 13m reads as an alarm", () => {
    const prev = metrics({ lead85: 2 * DAY, blocked: 13 * 60 });
    expect(worstRegression(metrics({ lead85: 2 * DAY, blocked: 3 * DAY }), prev)).toBe(
      "Blocked time rose from 13m to 3d",
    );
    // Under 10× the multiple still reads.
    expect(worstRegression(metrics({ queue50: 9 * 60 }), metrics({ queue50: 60 }))).toBe(
      "Queue time P50 up 9× (1m → 9m)",
    );
  });
  it("says a multiple from 3× up, like the tiles", () => {
    expect(worstRegression(metrics({ cycle85: 250 }), metrics({}))).toBe(
      "Cycle time P85 up 150% (1m → 4m)",
    );
  });
});

describe("teamHeadline with a health drop", () => {
  const was = (healthBefore: number | null) => ({ ...calm, healthBefore });
  const fell = { band: "healthy", score: 82 } as DeliveryHealth;
  it("never calls a team Healthy when its health fell 10 points or more", () => {
    expect(teamHeadline(sys({ stages: slow }), fell, was(100))).toEqual({
      risk: "Health fell 18 points (100 → 82) vs the previous 30 days.",
      rest: CLAUSE,
      target: "health",
    });
  });
  it("a smaller drop stays calm", () => {
    expect(teamHeadline(sys({}), fell, was(90)).rest).toBe("Healthy (82).");
    expect(teamHeadline(sys({}), fell, was(null)).rest).toBe("Healthy (82).");
  });
  it("a regression leads, and the rest no longer says health still scores", () => {
    expect(teamHeadline(sys({}), fell, { ...worse, healthBefore: 100 })).toEqual({
      risk: "Lead time P50 up 80% vs the previous 30 days.",
      rest: "Health fell to 82 from 100.",
      target: "lead-time",
    });
  });
});
