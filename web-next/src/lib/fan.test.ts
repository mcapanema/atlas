import { describe, expect, it } from "vitest";

import { forecastFan, type Fan } from "./fan";

const DAY = 86_400_000;
const ORIGIN = Date.parse("2026-12-09");

// 100 simulations: 10 finish on day 2, 40 on day 4, 35 on day 6, 15 on day 10.
const outcomes = [
  { days: 2, trials: 10 },
  { days: 4, trials: 40 },
  { days: 6, trials: 35 },
  { days: 10, trials: 15 },
];
const history = [
  { day: "2026-12-07", done: 40 },
  { day: "2026-12-08", done: 43 },
  { day: "2026-12-09", done: 46 },
];

describe("forecastFan", () => {
  const fan = forecastFan({
    history,
    outcomes,
    windowEnd: "2026-12-09T00:00:00Z",
    remaining: 8,
  }) as Fan;

  it("reads the finish day of each percentile from the simulations", () => {
    // P5 and P15 land in day 2 and day 4; P50 at day 4; P85 at day 6; P95 at day 10.
    expect(fan.finishDays).toEqual({ p05: 2, p15: 4, p50: 4, p85: 6, p95: 10 });
  });

  it("draws finished work so far from the period's start, then fans to the target", () => {
    expect(fan.rows[0]).toEqual({ t: ORIGIN - 2 * DAY, done: 0 });
    const now = fan.rows.find((r) => r.t === ORIGIN);
    // The fan starts where the actual line ends, so the two meet.
    expect(now).toMatchObject({ done: 6, p50: 6, inner: [6, 6], outer: [6, 6] });
    expect(fan.target).toBe(14);
  });

  it("each band reaches the target on its percentile's finish day", () => {
    const at = (d: number) => fan.rows.find((r) => r.t === ORIGIN + d * DAY);
    expect(at(2)?.outer?.[1]).toBe(14); // the fastest path (P5) is done on day 2
    expect(at(4)?.p50).toBe(14);
    expect(at(6)?.inner?.[0]).toBe(14); // the P85 path is done on day 6
    expect(at(10)?.outer?.[0]).toBe(14);
    expect(at(5)?.outer?.[0]).toBe(10); // P95 halfway: 6 + 8 * 5/10
  });

  it("draws the paths to the P95 day, with room after it", () => {
    expect(fan.rows.at(-1)?.t).toBe(ORIGIN + 10 * DAY);
    // Two days past P95, so the outer band does not run into the edge.
    expect(fan.domain).toEqual([ORIGIN - 2 * DAY, ORIGIN + 12 * DAY]);
  });

  it("marks the P50, P85 and P95 finish days", () => {
    expect(fan.marks).toEqual([
      { text: "P50", t: ORIGIN + 4 * DAY },
      { text: "P85", t: ORIGIN + 6 * DAY },
      { text: "P95", t: ORIGIN + 10 * DAY },
    ]);
  });

  it("shows a fixed two-week run-up, so a what-if does not move the history", () => {
    const long = Array.from({ length: 60 }, (_, i) => ({
      day: new Date(ORIGIN - (59 - i) * DAY).toISOString().slice(0, 10),
      done: i * 3,
    }));
    const of = (remaining: number, days: number) =>
      forecastFan({
        history: long,
        outcomes: [{ days, trials: 1 }],
        windowEnd: "2026-12-09",
        remaining,
      }) as Fan;
    const actual = of(8, 10);
    const whatIf = of(60, 40);
    expect(actual.rows[0]).toEqual({ t: ORIGIN - 14 * DAY, done: 0 });
    expect(whatIf.rows[0]).toEqual(actual.rows[0]);
    expect(whatIf.rows.find((r) => r.t === ORIGIN)?.done).toBe(42);
  });

  it("has no fan without simulations", () => {
    expect(
      forecastFan({ history, outcomes: [], windowEnd: "2026-12-09", remaining: 8 }),
    ).toBeNull();
  });
});
