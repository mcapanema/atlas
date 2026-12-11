import { describe, expect, it } from "vitest";

import type { Forecast } from "../api/forecasts";
import type { BugMetrics, FlowHistory, FlowMetrics, StateTimes } from "../api/metrics";
import { deriveTeamSystem, longerBelowFloor, periodBottleneck, slowestStage } from "./teamSystem";
import type { StageReading, TeamSystem } from "./teamSystem";

const stage = (state: string, share: number) => ({ state, share });

describe("periodBottleneck", () => {
  it("names no bottleneck when the top two shares are within the margin", () => {
    const r = periodBottleneck(
      [stage("In Progress", 0.39), stage("In Review", 0.38), stage("QA", 0.23)],
      "In Progress",
    );
    expect(r).toEqual({ state: null, split: ["In Progress", "In Review"] });
  });

  it("keeps the named bottleneck when it leads by the margin or more", () => {
    expect(periodBottleneck([stage("A", 0.5), stage("B", 0.45)], "A")).toEqual({
      state: "A",
      split: null,
    });
  });

  it("never calls one state a split, and follows the API's null", () => {
    expect(periodBottleneck([stage("A", 1)], "A")).toEqual({ state: "A", split: null });
    expect(periodBottleneck([stage("A", 0.6), stage("B", 0.4)], null)).toEqual({
      state: null,
      split: null,
    });
  });
});

// A 7-day window is 8 history points: a baseline day plus 7 days (7 deltas).
function history(points: Array<[number, number]>): FlowHistory {
  return {
    window_start: "2026-11-28",
    window_end: "2026-12-05",
    bucket_days: 1,
    buckets: [],
    data_as_of: null,
    days: points.map(([in_progress, done], i) => ({
      day: `2026-11-${String(10 + i).padStart(2, "0")}`,
      todo: 0,
      in_progress,
      done,
    })),
  };
}

// in_progress + done: 30 -> 100 (+70); done: 20 -> 92 (+72).
const WEEK = history([
  [10, 20],
  [10, 30],
  [10, 40],
  [10, 50],
  [10, 60],
  [10, 70],
  [10, 80],
  [8, 92],
]);

const metrics = { wip: 17 } as FlowMetrics;

function stateTimes(rows: Array<[string, boolean]>, bottleneck: string | null): StateTimes {
  return {
    bottleneck,
    states: rows.map(([state, wait_state], i) => ({
      state,
      wait_state,
      queue: i + 1,
      median_seconds: 100 * (i + 1),
      share: 0.5 - 0.2 * i,
      total_seconds: 1,
      items: 1,
      team: null,
    })),
    min_sample: 5,
  } as unknown as StateTimes;
}

const base = { history: WEEK, metrics, stateTimes: stateTimes([], null), stateOrder: [] };

describe("deriveTeamSystem", () => {
  it("arrivals and completions per week from CFD deltas", () => {
    const s = deriveTeamSystem(base);
    expect(s.arrivalsPerWeek).toBe(70);
    expect(s.completionsPerWeek).toBe(72);
  });

  it("does not clamp a negative day", () => {
    const s = deriveTeamSystem({
      ...base,
      history: history([
        [10, 20],
        [5, 20],
        [5, 27],
      ]),
    });
    // (-5 + 7) / 2 deltas x 7
    expect(s.arrivalsPerWeek).toBe(7);
  });

  it("returns null rates for fewer than two points", () => {
    const s = deriveTeamSystem({ ...base, history: history([[1, 1]]) });
    expect(s.arrivalsPerWeek).toBeNull();
    expect(s.completionsPerWeek).toBeNull();
  });

  it("deriveTeamSystem returns null load when throughput is zero", () => {
    const s = deriveTeamSystem({
      ...base,
      history: history([
        [3, 5],
        [3, 5],
        [3, 5],
      ]),
    });
    expect(s.completionsPerWeek).toBe(0);
  });

  it("has no load when completions go negative (more items left Done than entered it)", () => {
    const s = deriveTeamSystem({
      ...base,
      history: history([
        [3, 9],
        [3, 7],
        [3, 5],
      ]),
    });
    expect(s.completionsPerWeek).toBeLessThan(0);
  });

  it("bugShare is null unless bug metrics are ok", () => {
    const bugs = (state: BugMetrics["state"], completed: number, non: number) =>
      ({
        state,
        completed,
        non_bug_completed: non,
        buckets: [],
        bucket_days: 7,
      }) as unknown as BugMetrics;
    expect(deriveTeamSystem({ ...base, bugs: bugs("no_mapping", 3, 7) }).bugShare).toBeNull();
    expect(deriveTeamSystem({ ...base, bugs: bugs("ok", 0, 0) }).bugShare).toBeNull();
    expect(deriveTeamSystem({ ...base, bugs: bugs("ok", 3, 7) }).bugShare).toBeCloseTo(0.3);
    expect(deriveTeamSystem(base).bugShare).toBeNull();
  });

  it("bugSpike is null without bug metrics", () => {
    expect(deriveTeamSystem(base).bugSpike).toBeNull();
  });

  it("stages follow the team's workflow order and flag the bottleneck", () => {
    const st = stateTimes(
      [
        ["Review", true],
        ["Doing", false],
        ["Extra", false],
      ],
      "Review",
    );
    const s = deriveTeamSystem({ ...base, stateTimes: st, stateOrder: ["Doing", "Review"] });
    expect(s.stages.map((x) => x.state)).toEqual(["Doing", "Review", "Extra"]);
    expect(s.stages[1]).toEqual({
      state: "Review",
      wip: 1,
      medianSeconds: 100,
      share: 0.5,
      isWait: true,
      isBottleneck: true,
      items: 1,
    });
    expect(s.minSample).toBe(5);
    expect(s.stages[0]?.isBottleneck).toBe(false);
    expect(s.bottleneck).toBe("Review");
  });

  it("leaves out waiting-to-start states with nothing in them now", () => {
    // Backlog time is only counted when started work is moved back: it is not a stage work moves through.
    const row = (state: string, queue: number) => ({
      state,
      wait_state: false,
      queue,
      median_seconds: 100,
      share: 0.1,
      total_seconds: 1,
      items: 9,
      team: null,
    });
    const st = {
      ...stateTimes([], "Doing"),
      states: [row("Backlog", 0), row("Todo", 1), row("Doing", 2), row("Done", 0)],
    } as StateTimes;
    const order = ["Backlog", "Todo", "Doing", "Done"];
    const s = deriveTeamSystem({ ...base, stateTimes: st, stateOrder: order });
    expect(s.stages.map((x) => x.state)).toEqual(["Todo", "Doing", "Done"]);
  });

  it("keeps a waiting-to-start state the API names the bottleneck", () => {
    const st = stateTimes([["Backlog", false]], "Backlog");
    const s = deriveTeamSystem({
      ...base,
      stateTimes: { ...st, states: st.states.map((x) => ({ ...x, queue: 0 })) },
      stateOrder: ["Backlog", "Doing"],
    });
    expect(s.stages.map((x) => x.state)).toEqual(["Backlog"]);
  });

  it("keeps stateTimes order when the workflow order is unknown", () => {
    const st = stateTimes(
      [
        ["B", false],
        ["A", false],
      ],
      null,
    );
    expect(deriveTeamSystem({ ...base, stateTimes: st }).stages.map((x) => x.state)).toEqual([
      "B",
      "A",
    ]);
  });

  it("carries the forecast's remaining count, null without a forecast", () => {
    expect(deriveTeamSystem(base).forecastRemaining).toBeNull();
    const forecast = { remaining: 227, completion: null } as Forecast;
    expect(deriveTeamSystem({ ...base, forecast }).forecastRemaining).toBe(227);
  });

  it("rates Flow's throughput per week over the period, null without a period", () => {
    expect(deriveTeamSystem(base).finishedPerWeek).toBeNull();
    const week = {
      ...metrics,
      completed: 33,
      window_start: "2026-12-02T00:00:00Z",
      window_end: "2026-12-09T00:00:00Z",
    };
    expect(deriveTeamSystem({ ...base, metrics: week }).finishedPerWeek).toBe(33);
    const fortnight = { ...week, window_start: "2026-11-25T00:00:00Z" };
    expect(deriveTeamSystem({ ...base, metrics: fortnight }).finishedPerWeek).toBe(16.5);
  });

  it("carries the WIP the diagram's stage counts are reconciled against", () => {
    expect(deriveTeamSystem(base).wip).toBe(17);
  });

  it("reports the forecast's history basis in days, null without a forecast", () => {
    expect(deriveTeamSystem(base).forecastBasisDays).toBeNull();
    const forecast = {
      window_start: "2026-09-06T00:00:00Z",
      window_end: "2026-12-05T00:00:00Z",
      completion: null,
    } as Forecast;
    expect(deriveTeamSystem({ ...base, forecast }).forecastBasisDays).toBe(90);
  });

  it("forecastP85 is null without a forecast", () => {
    expect(deriveTeamSystem(base).forecastP85).toBeNull();
    expect(
      deriveTeamSystem({ ...base, forecast: { completion: null } as Forecast }).forecastP85,
    ).toBeNull();
    const forecast = { completion: { p85_date: "2026-12-20" } } as Forecast;
    expect(deriveTeamSystem({ ...base, forecast }).forecastP85).toBe("2026-12-20");
  });
});

describe("slowestStage", () => {
  const st = (state: string, medianSeconds: number, items: number) =>
    ({ state, medianSeconds, items }) as StageReading;
  const sys = (stages: StageReading[]) => ({ stages, minSample: 5 }) as TeamSystem;
  it("picks the largest median among stages with enough items", () => {
    const s = sys([st("In Review", 18 * 3600, 40), st("Waiting for Deploy", 44 * 3600, 12)]);
    expect(slowestStage(s)?.state).toBe("Waiting for Deploy");
  });
  it("skips stages below the sample floor", () => {
    const s = sys([st("In Review", 18 * 3600, 40), st("Blocked", 44 * 86400, 1)]);
    expect(slowestStage(s)?.state).toBe("In Review");
  });
  it("is null without stages", () => {
    expect(slowestStage(sys([]))).toBeNull();
  });
});

describe("longerBelowFloor", () => {
  const st = (state: string, medianSeconds: number, items: number) =>
    ({ state, medianSeconds, items }) as StageReading;
  const sys = (stages: StageReading[]) => ({ stages, minSample: 5 }) as TeamSystem;
  it("is true when a stage below the floor has a longer median", () => {
    const stages = [st("In Review", 3 * 86400, 40), st("Blocked", 44 * 86400, 1)];
    expect(longerBelowFloor(sys(stages), stages[0])).toBe(true);
  });
  it("is false when every stage meets the floor", () => {
    const stages = [st("In Review", 3 * 86400, 40), st("QA", 44 * 86400, 9)];
    expect(longerBelowFloor(sys(stages), stages[0])).toBe(false);
  });
});
