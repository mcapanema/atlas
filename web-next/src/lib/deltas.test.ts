import { describe, expect, it } from "vitest";

import { compareToPrevious } from "./deltas";

describe("compareToPrevious", () => {
  it("a rise of 3x or more reads as a multiple, not a huge percent", () => {
    expect(compareToPrevious(567, 100, "lower", 7)).toEqual({
      kind: "change",
      text: "↑ 5.7× vs previous 7 days",
      tone: "worse",
    });
    expect(compareToPrevious(3_000, 100, "higher", 7)).toMatchObject({
      text: "↑ 30× vs previous 7 days",
    });
  });

  it("a rise from a near-zero base caps at over 100x", () => {
    // 13m 33s -> 3d 15h was "↑ 38527%": the base is noise, the size is not the news.
    expect(compareToPrevious(313_200, 813, "lower", 7)).toMatchObject({
      text: "↑ over 100× vs previous 7 days",
    });
  });

  it("just under 3x stays a percent", () => {
    expect(compareToPrevious(290, 100, "lower", 7)).toMatchObject({
      text: "↑ 190% vs previous 7 days",
    });
  });

  it("a rise of 3x or more reads as a multiple, not a huge percent", () => {
    expect(compareToPrevious(567, 100, "lower", 7)).toEqual({
      kind: "change",
      text: "↑ 5.7× vs previous 7 days",
      tone: "worse",
    });
    expect(compareToPrevious(3_000, 100, "higher", 7)).toMatchObject({
      text: "↑ 30× vs previous 7 days",
    });
  });

  it("a rise from a near-zero base caps at over 100x", () => {
    // 3m -> 3d 15h was "↑ 38527%": the base is noise, the size is not the news.
    expect(compareToPrevious(313_200, 813, "lower", 7)).toMatchObject({
      text: "↑ over 100× vs previous 7 days",
    });
  });

  it("just under 3x stays a percent", () => {
    expect(compareToPrevious(290, 100, "lower", 7)).toMatchObject({
      text: "↑ 190% vs previous 7 days",
    });
  });

  it("lower-is-better duration that fell reads as better", () => {
    expect(compareToPrevious(82, 100, "lower", 30)).toEqual({
      kind: "change",
      text: "↓ 18% vs previous 30 days",
      tone: "better",
    });
  });
  it("higher-is-better count that fell reads as worse", () => {
    expect(compareToPrevious(60, 80, "higher", 7)).toEqual({
      kind: "change",
      text: "↓ 25% vs previous 7 days",
      tone: "worse",
    });
  });
  it("neither direction is neutral", () => {
    expect(compareToPrevious(12, 9, "neither", 30)).toEqual({
      kind: "change",
      text: "↑ 33% vs previous 30 days",
      tone: "neutral",
    });
  });
  it("under 5% is about the same", () => {
    expect(compareToPrevious(103, 100, "lower", 30)).toEqual({
      kind: "same",
      text: "About the same as the previous 30 days",
    });
  });
  it("points for a ratio, under 1 point is the same", () => {
    expect(compareToPrevious(0.48, 0.42, "higher", 30, "points")).toEqual({
      kind: "change",
      text: "↑ 6 pts vs previous 30 days",
      tone: "better",
    });
    expect(compareToPrevious(0.425, 0.42, "higher", 30, "points").kind).toBe("same");
  });
  it("no earlier data", () => {
    expect(compareToPrevious(5, null, "lower", 30)).toEqual({ kind: "none" });
    expect(compareToPrevious(null, 5, "lower", 30)).toEqual({ kind: "none" });
  });
  it("one day is singular", () => {
    expect(compareToPrevious(2, 1, "higher", 1)).toMatchObject({ text: "↑ 100% vs previous day" });
  });
  it("zero against zero is the same", () => {
    expect(compareToPrevious(0, 0, "lower", 30)).toEqual({
      kind: "same",
      text: "About the same as the previous 30 days",
    });
    expect(compareToPrevious(0, 0, "higher", 1)).toEqual({
      kind: "same",
      text: "About the same as the previous day",
    });
  });
  it("up from zero has no percentage and keeps its tone", () => {
    expect(compareToPrevious(5, 0, "higher", 30)).toEqual({
      kind: "change",
      text: "↑ from 0 vs previous 30 days",
      tone: "better",
    });
    expect(compareToPrevious(7_200, 0, "lower", 7)).toEqual({
      kind: "change",
      text: "↑ from 0 vs previous 7 days",
      tone: "worse",
    });
    expect(compareToPrevious(3, 0, "neither", 30)).toMatchObject({ tone: "neutral" });
  });
  it("an instant compares to N days earlier", () => {
    expect(compareToPrevious(4, 3, "neither", 30, "percent", "instant")).toMatchObject({
      text: "↑ 33% vs 30 days earlier",
    });
    expect(compareToPrevious(2, 3, "neither", 30, "percent", "instant")).toMatchObject({
      text: "↓ 33% vs 30 days earlier",
    });
    expect(compareToPrevious(3, 3, "neither", 30, "percent", "instant")).toEqual({
      kind: "same",
      text: "About the same as 30 days earlier",
    });
    expect(compareToPrevious(3, 3, "neither", 1, "percent", "instant")).toEqual({
      kind: "same",
      text: "About the same as 1 day earlier",
    });
    expect(compareToPrevious(4, 3, "neither", 1, "percent", "instant")).toMatchObject({
      text: "↑ 33% vs 1 day earlier",
    });
  });
});
