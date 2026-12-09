import { describe, expect, it } from "vitest";

import {
  axisTicks,
  bucketHeading,
  bugRows,
  cfdRows,
  forecastDistribution,
  forecastTooltip,
  leadTimeRows,
  leadTimeTooltip,
  percentileMarks,
  periodDomain,
  throughputRows,
  throughputTitle,
  tickDay,
  trendRows,
  windowDomain,
  wipRows,
} from "./chartData";

const DAY = 86_400_000;
const days = [
  { day: "2026-11-05", todo: 10, in_progress: 2, done: 100 },
  { day: "2026-11-06", todo: 9, in_progress: 3, done: 104 },
];

describe("chartData", () => {
  it("cfd is rebased on the day before the period, which it does not draw", () => {
    // The first day is the baseline: the period label names the N days after it.
    const rows = cfdRows(days);
    expect(rows.map((r) => r.done)).toEqual([4]);
    expect(rows[0]).toMatchObject({ t: Date.parse("2026-11-06"), inProgress: 3, todo: 9 });
    expect(cfdRows([days[0]]).map((r) => r.done)).toEqual([0]);
    expect(cfdRows([])).toEqual([]);
  });

  it("never rebases below zero", () => {
    expect(cfdRows([days[1], days[0]]).map((r) => r.done)).toEqual([0]);
  });

  it("starts the daily charts on the period's first day, as its label does", () => {
    const [from, to] = periodDomain("2026-11-05T00:00:00Z", "2026-12-05T00:00:00Z");
    expect(to - from).toBe(29 * DAY);
    expect(from).toBe(Date.parse("2026-11-06"));
    expect(wipRows(days).map((r) => r.t)).toEqual([from]);
  });

  it("throughput and wip share the x domain", () => {
    const [from, to] = windowDomain("2026-11-05T00:00:00Z", "2026-12-05T00:00:00Z");
    expect(to - from).toBe(30 * DAY);
    expect(throughputRows([{ start: "2026-11-05", end: "2026-11-12", completed: 3 }], 7)[0].t).toBe(
      from + 7 * DAY,
    );
  });

  it("builds evenly spaced whole-day ticks including both ends", () => {
    const ticks = axisTicks([0, 30 * DAY]);
    expect(ticks).toHaveLength(5);
    expect(ticks[0]).toBe(0);
    expect(ticks[4]).toBe(30 * DAY);
    expect(axisTicks([0, 2 * DAY], 5)).toEqual([0, DAY, 2 * DAY]);
    expect(axisTicks([0, 0])).toEqual([0, DAY]);
  });

  it("spaces a short window's ticks evenly: daily up to a week, every other day to two", () => {
    const days = (ticks: number[]) => ticks.map((t) => t / DAY);
    // Rounding 7 days into 5 ticks gave 0, 2, 4, 5, 7: uneven gaps on the axis.
    expect(days(axisTicks([0, 7 * DAY]))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(days(axisTicks([0, 14 * DAY]))).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(days(axisTicks([0, 13 * DAY]))).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("formats tick days without a year", () => {
    expect(tickDay(Date.parse("2026-11-05T00:00:00Z"))).toBe("5 Nov");
  });

  it("names the throughput bucket", () => {
    expect(throughputTitle(1)).toBe("Daily throughput");
    expect(throughputTitle(7)).toBe("Weekly throughput");
  });

  it("maps bug buckets", () => {
    expect(
      bugRows([{ start: "a", end: "2026-11-05", created: 2, completed: 1 }], 7)[0],
    ).toMatchObject({
      created: 2,
      completed: 1,
    });
  });

  it("trend rows keep snapshots with a lead time, in days", () => {
    const rows = trendRows([
      {
        captured_on: "2026-11-05",
        lead_time_p50_seconds: 86_400 * 2.26,
        lead_time_p85_seconds: null,
      },
      { captured_on: "2026-11-06", lead_time_p50_seconds: null, lead_time_p85_seconds: null },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ p50: 2.3, p85: null });
  });

  const hist = (p50: number | null, p85: number | null) => ({
    bins: [0, 1, 2, 3].map((d) => ({ start_days: d, end_days: d + 1, count: d })),
    p50_seconds: p50 === null ? null : p50 * 86_400,
    p85_seconds: p85 === null ? null : p85 * 86_400,
  });

  it("equal P50 and P85 render one merged label", () => {
    expect(percentileMarks(hist(1.2, 1.8))).toEqual([{ at: "1d", text: "P50 = P85" }]);
  });

  it("keeps distinct percentile labels and skips missing ones", () => {
    expect(percentileMarks(hist(0.5, 2.5))).toEqual([
      { at: "0d", text: "P50" },
      { at: "2d", text: "P85" },
    ]);
    expect(percentileMarks(hist(null, null))).toEqual([]);
    expect(leadTimeRows(hist(null, null))[2]).toEqual({ label: "2d", count: 2, span: "2–3 days" });
  });

  it("words each mark with its value when given a formatter", () => {
    const fmt = (s: number) => `${s / 86_400}d`;
    expect(percentileMarks(hist(0.5, 2.5), fmt)).toEqual([
      { at: "0d", text: "P50 · 0.5d" },
      { at: "2d", text: "P85 · 2.5d" },
    ]);
  });

  it("snaps forecast marks onto bars and drops an off-chart target", () => {
    const outcomes = [
      { days: 10, trials: 5 },
      { days: 12, trials: 9 },
    ];
    const p = { p50Date: "2026-12-16", p85Date: "2026-12-30", targetDate: "2026-12-12" };
    const { rows, marks } = forecastDistribution(outcomes, "2026-12-05T19:35:00Z", p);
    expect(rows.map((r) => r.label)).toEqual(["15 Dec", "17 Dec"]);
    // P50 (day 11) snaps forward to day 12; P85 (day 25) clamps to the last bar.
    expect(marks).toEqual([
      { at: "17 Dec", text: "P50" },
      { at: "17 Dec", text: "P85" },
    ]);
    const on = forecastDistribution(outcomes, "2026-12-05T00:00:00Z", {
      ...p,
      targetDate: "2026-12-15",
    });
    expect(on.marks.at(-1)).toEqual({ at: "15 Dec", text: "Target" });
    expect(forecastDistribution([], "2026-12-05", p).marks).toEqual([]);
  });

  it("folds the tail after the 95th-percentile item into one bin", () => {
    // 21 items a day apart, then one 112-day outlier: the 95th-percentile item
    // (the 21st of 22) sits in the 20d bin, so everything after folds.
    const bins = Array.from({ length: 113 }, (_, d) => ({
      start_days: d,
      end_days: d + 1,
      count: d <= 20 || d === 112 ? 1 : 0,
    }));
    const rows = leadTimeRows({ bins, p50_seconds: null, p85_seconds: null });
    expect(rows).toHaveLength(22);
    expect(rows[20]).toEqual({ label: "20d", count: 1, span: "20–21 days" });
    expect(rows.at(-1)).toEqual({ label: "≥ 21d", count: 1, span: "21 days or more" });
  });

  it("leaves a histogram whose last bin holds the 95th percentile unfolded", () => {
    expect(leadTimeRows(hist(null, null))).toHaveLength(4);
    const empty = [0, 1, 2].map((d) => ({ start_days: d, end_days: d + 1, count: 0 }));
    expect(leadTimeRows({ bins: empty, p50_seconds: null, p85_seconds: null })).toHaveLength(3);
  });

  it("labels each bucket by its end day", () => {
    const end = "2026-11-12T00:00:00Z";
    expect(throughputRows([{ start: "2026-11-05", end, completed: 3 }], 7)[0].label).toBe("12 Nov");
    expect(bugRows([{ start: "2026-11-05", end, created: 1, completed: 2 }], 7)[0].label).toBe(
      "12 Nov",
    );
  });

  it("dates forecast bars in full for the tooltip", () => {
    const { rows } = forecastDistribution([{ days: 32, trials: 156 }], "2026-12-05T00:00:00Z", {
      p50Date: "2027-01-06",
      p85Date: "2027-01-06",
    });
    expect(rows[0]).toMatchObject({ label: "6 Jan", date: "6 Jan 2027", count: 156 });
  });

  it("words a forecast bar as simulations finishing on its day", () => {
    expect(forecastTooltip({ label: "6 Jan", date: "6 Jan 2027", count: 156 }, 2000)).toBe(
      "156 of 2,000 simulations finished on 6 Jan 2027 (7.8%)",
    );
  });

  it("adds the running share of simulations finished by each forecast bar", () => {
    const { rows } = forecastDistribution(
      [
        { days: 1, trials: 1 },
        { days: 2, trials: 3 },
      ],
      "2026-12-05T00:00:00Z",
      { p50Date: "2026-12-07", p85Date: "2026-12-07" },
    );
    expect(rows.map((r) => r.cumulative)).toEqual([0.25, 1]);
    expect(forecastTooltip(rows[0], 4)).toBe(
      "1 of 4 simulations finished on 6 Dec 2026 (25.0%); 25% had finished by then",
    );
  });

  it("marks a short oldest bucket as partial on the axis", () => {
    const week = { start: "2026-11-08T14:00:00Z", end: "2026-11-15T14:00:00Z", completed: 3 };
    const rows = throughputRows(
      [{ start: "2026-11-06T14:00:00Z", end: "2026-11-08T14:00:00Z", completed: 7 }, week],
      7,
    );
    expect(rows[0]).toMatchObject({ partial: true, label: "8 Nov (2d)" });
    expect(rows[0].heading).toBe("2 days to 8 Nov 2026");
    expect(rows[1]).toMatchObject({ partial: false, label: "15 Nov" });
    const bugs = bugRows(
      [{ start: "2026-11-06T14:00:00Z", end: "2026-11-08T14:00:00Z", created: 1, completed: 1 }],
      7,
    );
    expect(bugs[0]).toMatchObject({ partial: true, label: "8 Nov (2d)" });
  });

  it("heads a bucket by what it covers, not a bare end date", () => {
    const end = "2026-11-22T14:00:00Z";
    expect(bucketHeading("2026-11-21T14:00:00Z", end)).toBe("22 Nov 2026");
    expect(bucketHeading("2026-11-15T14:00:00Z", end)).toBe("Week to 22 Nov 2026");
    expect(bucketHeading("2026-11-19T14:00:00Z", end)).toBe("3 days to 22 Nov 2026");
    expect(
      throughputRows([{ start: "2026-11-15T14:00:00Z", end, completed: 3 }], 7)[0].heading,
    ).toBe("Week to 22 Nov 2026");
  });

  it("words a lead-time bin as how long its items took", () => {
    const rows = leadTimeRows(hist(null, null));
    expect(leadTimeTooltip(rows[0])).toBe(`${rows[0].count} items took under 1 day`);
    expect(leadTimeTooltip({ label: "7d", count: 1, span: "7–8 days" })).toBe(
      "1 item took 7–8 days",
    );
    expect(leadTimeTooltip({ label: "7d", count: 2 })).toBe("2 items took 7d");
  });
});
