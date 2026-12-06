import { describe, expect, it } from "vitest";

import {
  forecastMeaning,
  loadMeaning,
  percentileMeaning,
  rateMeaning,
  stageMeaning,
  throughputSentence,
} from "./meaning";

const DAY = 86_400;
const HOUR = 3_600;

describe("percentileMeaning", () => {
  it("says what half and 85% of finished work took, from created", () => {
    expect(percentileMeaning(2 * DAY + 23 * HOUR, 11 * DAY, "created")).toBe(
      "Half the work finished within 2d 23h of being created; 85% within 11d.",
    );
  });

  it("says started for cycle time", () => {
    expect(percentileMeaning(DAY + 2 * HOUR, 3 * DAY + 19 * HOUR, "started")).toBe(
      "Half the work finished within 1d 2h of being started; 85% within 3d 19h.",
    );
  });

  it("says nothing finished when there is no P50", () => {
    expect(percentileMeaning(null, null, "created")).toBe("No work finished in this period.");
  });

  it("drops the 85% clause when only the median is known", () => {
    expect(percentileMeaning(DAY, null, "started")).toBe(
      "Half the work finished within 1d of being started.",
    );
  });
});

describe("rateMeaning", () => {
  it("reads as a weekly rate, one decimal below 10", () => {
    expect(rateMeaning(63)).toBe("63 a week");
    expect(rateMeaning(0.4)).toBe("0.4 a week");
    expect(rateMeaning(12.6)).toBe("13 a week");
  });

  it("keeps a real minus, but no negative zero", () => {
    expect(rateMeaning(-3)).toBe("−3.0 a week");
    expect(rateMeaning(-0.01)).toBe("0.0 a week");
  });

  it("is a dash without a rate", () => {
    expect(rateMeaning(null)).toBe("—");
  });
});

describe("loadMeaning", () => {
  it("counts days below a week, at least one", () => {
    expect(loadMeaning(0.2)).toBe("About 1 day of work in progress at this pace.");
    expect(loadMeaning(0.5)).toBe("About 4 days of work in progress at this pace.");
  });

  it("says a week once the rounded days reach seven", () => {
    expect(loadMeaning(0.93)).toBe("About 1 week of work in progress at this pace.");
    expect(loadMeaning(0.99)).toBe("About 1 week of work in progress at this pace.");
    expect(loadMeaning(0.92)).toBe("About 6 days of work in progress at this pace.");
  });

  it("counts weeks from a week up, one decimal below 10", () => {
    expect(loadMeaning(2.35)).toBe("About 2.4 weeks of work in progress at this pace.");
    expect(loadMeaning(12.4)).toBe("About 12 weeks of work in progress at this pace.");
  });

  it("is singular for exactly one week, with no decimal", () => {
    expect(loadMeaning(1)).toBe("About 1 week of work in progress at this pace.");
    expect(loadMeaning(1.04)).toBe("About 1 week of work in progress at this pace.");
  });

  it("never prints a rounded-up 10.0", () => {
    expect(loadMeaning(9.96)).toBe("About 10 weeks of work in progress at this pace.");
    expect(loadMeaning(3)).toBe("About 3 weeks of work in progress at this pace.");
  });

  it("says there is none when nothing is in progress", () => {
    expect(loadMeaning(0)).toBe("No work in progress.");
  });

  it("is a dash without a load", () => {
    expect(loadMeaning(null)).toBe("—");
  });
});

describe("stageMeaning", () => {
  const stage = { state: "In Review", wip: 8, medianSeconds: DAY, share: 0.53 };

  it("describes a working stage", () => {
    expect(stageMeaning({ ...stage, isWait: false, isBottleneck: false })).toBe(
      "Typical time here · 8 here now · 53% of in-progress time",
    );
  });

  it("says wait for a waiting state", () => {
    expect(stageMeaning({ ...stage, isWait: true, isBottleneck: false })).toBe(
      "Typical wait here · 8 here now · 53% of in-progress time",
    );
  });

  it("counts at the range end under a custom range", () => {
    expect(stageMeaning({ ...stage, isWait: false, isBottleneck: false }, true)).toBe(
      "Typical time here · 8 here at range end · 53% of in-progress time",
    );
  });
});

describe("forecastMeaning", () => {
  it("names the forecast's own basis", () => {
    expect(forecastMeaning(227, 90)).toBe(
      "85% chance the 227 remaining items are done by then, based on the last 90 days.",
    );
  });

  it("is singular for one day of basis", () => {
    expect(forecastMeaning(5, 1)).toBe(
      "85% chance the 5 remaining items are done by then, based on the last 1 day.",
    );
  });

  it("is singular for one item", () => {
    expect(forecastMeaning(1, 90)).toBe(
      "85% chance the 1 remaining item is done by then, based on the last 90 days.",
    );
  });
});

describe("throughputSentence", () => {
  it("names the day a daily bucket finished on, and the week a weekly one ends", () => {
    const bucket = { start: "2026-12-03T00:00:00Z", end: "2026-12-04T00:00:00Z", completed: 3 };
    expect(throughputSentence(bucket, 1)).toBe("3 finished on 3 Dec 2026");
    const week = { start: "2026-11-27T00:00:00Z", end: "2026-12-04T00:00:00Z", completed: 9 };
    expect(throughputSentence(week, 7)).toBe("9 finished in the week to 4 Dec 2026");
  });
});
