import { describe, expect, it } from "vitest";

import type { BugMetrics } from "../api/metrics";
import { bugSpike } from "./bugs";

const DAY = 86_400_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");

/** Buckets of `bucketDays` each; a [created, days] pair makes a short (partial) one. */
const bugs = (created: Array<number | [number, number]>, bucketDays = 7, state = "ok") => {
  let at = T0;
  const buckets = created.map((c) => {
    const [n, days] = Array.isArray(c) ? c : [c, bucketDays];
    const b = {
      start: new Date(at).toISOString(),
      end: new Date(at + days * DAY).toISOString(),
      created: n,
      completed: 0,
    };
    at += days * DAY;
    return b;
  });
  return { state, bucket_days: bucketDays, buckets } as unknown as BugMetrics;
};

describe("bugSpike", () => {
  it("finds a spike only in full buckets", () => {
    expect(bugSpike(bugs([[7, 2], 4, 5, 4, 19]))).toBe(
      "Bug inflow in the period's last week was 4× the earlier weeks' average",
    );
  });
  it("words a daily spike", () => {
    expect(bugSpike(bugs([1, 1, 1, 6], 1))).toBe(
      "Bug inflow on the period's last day was 6× the earlier days' average",
    );
  });
  it("is null without mapped bugs or data", () => {
    expect(bugSpike(bugs([4, 5, 4, 19], 7, "no_mapping"))).toBeNull();
    expect(bugSpike(undefined)).toBeNull();
  });
  it("is null when the latest bucket is ordinary, small or partial", () => {
    expect(bugSpike(bugs([4, 5, 4, 4]))).toBeNull();
    expect(bugSpike(bugs([0, 0, 0, 4]))).toBeNull();
    expect(bugSpike(bugs([4, 5, 4, [19, 3]]))).toBeNull();
  });
  it("needs two earlier full buckets", () => {
    expect(bugSpike(bugs([[3, 2], 4, 19]))).toBeNull();
  });
});
