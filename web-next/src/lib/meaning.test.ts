import { describe, expect, it } from "vitest";

import {
  forecastMeaning,
  loadMeaning,
  netFlowDetail,
  rateMeaning,
  spreadMeaning,
  stageMeaning,
  throughputSentence,
} from "./meaning";

const DAY = 86_400;
const HOUR = 3_600;

describe("spreadMeaning", () => {
  it("says how many times the P50 the P85 is, one decimal at most", () => {
    expect(spreadMeaning(3 * DAY, 7 * DAY)).toBe("P85 is 2.3× the P50.");
    expect(spreadMeaning(DAY, 2 * DAY)).toBe("P85 is 2× the P50.");
  });

  it("adds the date-promise reading when asked", () => {
    expect(spreadMeaning(DAY, 3 * DAY, true)).toBe(
      "P85 is 3× the P50. The wider the gap, the harder dates are to promise.",
    );
  });

  it("calls near-equal percentiles little spread", () => {
    expect(spreadMeaning(DAY, DAY + HOUR)).toBe("P85 matches the P50: little spread.");
  });

  it("has no ratio of a zero P50", () => {
    expect(spreadMeaning(0, DAY)).toBe("Half the work took no measurable time; 85% within 1d.");
  });

  it("says nothing finished without percentiles", () => {
    expect(spreadMeaning(null, null)).toBe("No work finished in this period.");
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
  it("names the diagram's load basis", () => {
    expect(loadMeaning(2 / 7)).toBe(
      "About 2 days of work in progress at this pace (net completions over the period).",
    );
  });

  it("counts days below a week, at least one", () => {
    expect(loadMeaning(0.2)).toBe(
      "About 1 day of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(0.5)).toBe(
      "About 4 days of work in progress at this pace (net completions over the period).",
    );
  });

  it("says a week once the rounded days reach seven", () => {
    expect(loadMeaning(0.93)).toBe(
      "About 1 week of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(0.99)).toBe(
      "About 1 week of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(0.92)).toBe(
      "About 6 days of work in progress at this pace (net completions over the period).",
    );
  });

  it("counts weeks from a week up, one decimal below 10", () => {
    expect(loadMeaning(2.35)).toBe(
      "About 2.4 weeks of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(12.4)).toBe(
      "About 12 weeks of work in progress at this pace (net completions over the period).",
    );
  });

  it("is singular for exactly one week, with no decimal", () => {
    expect(loadMeaning(1)).toBe(
      "About 1 week of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(1.04)).toBe(
      "About 1 week of work in progress at this pace (net completions over the period).",
    );
  });

  it("never prints a rounded-up 10.0", () => {
    expect(loadMeaning(9.96)).toBe(
      "About 10 weeks of work in progress at this pace (net completions over the period).",
    );
    expect(loadMeaning(3)).toBe(
      "About 3 weeks of work in progress at this pace (net completions over the period).",
    );
  });

  it("says there is none when nothing is in progress", () => {
    expect(loadMeaning(0)).toBe("No work in progress.");
  });

  it("is a dash without a load", () => {
    expect(loadMeaning(null)).toBe("—");
  });
});

describe("stageMeaning", () => {
  const stage = { state: "In Review", wip: 8, medianSeconds: 74_880, share: 0.38 };

  it("leads a stage with its typical time and count, the share being the figure", () => {
    expect(stageMeaning({ ...stage, isWait: false, isBottleneck: false })).toBe(
      "of in-progress time · typical time here 20h 48m · 8 here now",
    );
  });

  it("says wait for a waiting state", () => {
    expect(stageMeaning({ ...stage, isWait: true, isBottleneck: false })).toBe(
      "of in-progress time · typical wait here 20h 48m · 8 here now",
    );
  });

  it("counts at the range end under a custom range", () => {
    expect(stageMeaning({ ...stage, isWait: false, isBottleneck: false }, true)).toBe(
      "of in-progress time · typical time here 20h 48m · 8 here at range end",
    );
  });
});

describe("forecastMeaning", () => {
  it("names the forecast's own basis", () => {
    expect(forecastMeaning(227, 90)).toBe(
      "85% chance the 227 remaining items are done by then if nothing new arrives, based on the last 90 days.",
    );
  });

  it("is singular for one day of basis", () => {
    expect(forecastMeaning(5, 1)).toBe(
      "85% chance the 5 remaining items are done by then if nothing new arrives, based on the last 1 day.",
    );
  });

  it("is singular for one item", () => {
    expect(forecastMeaning(1, 90)).toBe(
      "85% chance the 1 remaining item is done by then if nothing new arrives, based on the last 90 days.",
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

describe("netFlowDetail", () => {
  it("flags a forecast when arrivals keep pace with completions", () => {
    expect(netFlowDetail(63, 69)).toBe("The backlog shrinks by about 6.0 a week net.");
    expect(netFlowDetail(53, 53)).toBe(
      "Arrivals keep pace with completions, so the backlog isn't shrinking.",
    );
    expect(netFlowDetail(40, 69)).toBeNull();
  });

  it("flags nothing without both rates", () => {
    expect(netFlowDetail(null, 69)).toBeNull();
    expect(netFlowDetail(63, null)).toBeNull();
    expect(netFlowDetail(5, 0)).toBeNull();
  });
});
