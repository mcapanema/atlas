import { describe, expect, it } from "vitest";

import {
  backlogShrinks,
  forecastMeaning,
  forecastMeaningCaptioned,
  netFlowDetail,
  netPace,
  netPaceCaption,
  onlyIfNothingArrives,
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

describe("stageMeaning", () => {
  const stage = { state: "In Review", wip: 8, medianSeconds: 74_880, share: 0.38, items: 40 };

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

describe("forecastMeaningCaptioned", () => {
  it("names the date it qualifies and drops the clause its caption already says", () => {
    expect(forecastMeaningCaptioned(227, 90, "2 Feb 2027")).toBe(
      "85% chance the 227 remaining items are done by 2 Feb 2027, based on the last 90 days.",
    );
    expect(forecastMeaningCaptioned(1, 1, "2 Feb 2027")).toBe(
      "85% chance the 1 remaining item is done by 2 Feb 2027, based on the last 1 day.",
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
    expect(netFlowDetail(63, 69)).toBe(
      "The backlog shrinks by about 6.0 a week net in this period.",
    );
    expect(netFlowDetail(53, 53)).toBe(
      "Arrivals keep pace with completions in this period, so the backlog isn't shrinking.",
    );
    expect(netFlowDetail(40, 69)).toBeNull();
  });

  it("flags at exactly 0.8x and names the 0.5 net boundaries", () => {
    expect(netFlowDetail(80, 100)).not.toBeNull();
    expect(netFlowDetail(79.9, 100)).toBeNull();
    expect(netFlowDetail(9.5, 10)).toBe(
      "The backlog shrinks by about 0.5 a week net in this period.",
    );
    expect(netFlowDetail(10.5, 10)).toBe(
      "Arrivals outpace completions, so the backlog grows by about 0.5 a week net in this period.",
    );
    expect(netFlowDetail(10, 10)).toBe(
      "Arrivals keep pace with completions in this period, so the backlog isn't shrinking.",
    );
  });

  it("says the backlog grows when arrivals exceed completions", () => {
    expect(netFlowDetail(80, 60)).toBe(
      "Arrivals outpace completions, so the backlog grows by about 20 a week net in this period.",
    );
  });

  it("flags nothing without both rates", () => {
    expect(netFlowDetail(null, 69)).toBeNull();
    expect(netFlowDetail(63, null)).toBeNull();
    expect(netFlowDetail(5, 0)).toBeNull();
  });
});

describe("backlogShrinks", () => {
  it("says whether the backlog shrinks at this pace", () => {
    expect(backlogShrinks(63, 69)).toBe(true);
    expect(backlogShrinks(53, 53)).toBe(false);
    expect(backlogShrinks(80, 60)).toBe(false);
    expect(backlogShrinks(null, 60)).toBeNull();
    expect(backlogShrinks(3, 0)).toBe(false);
    expect(backlogShrinks(0, 0)).toBeNull();
    expect(backlogShrinks(3, -1)).toBe(false);
    expect(backlogShrinks(null, 0)).toBeNull();
  });
});

describe("onlyIfNothingArrives", () => {
  it("words the date as conditional", () => {
    expect(onlyIfNothingArrives(225, 90, "12 Jan 2027")).toBe(
      "Only if nothing new arrives: 85% chance the 225 remaining items are done by 12 Jan 2027, based on the last 90 days.",
    );
    expect(onlyIfNothingArrives(1, 1, "12 Jan 2027")).toBe(
      "Only if nothing new arrives: 85% chance the 1 remaining item is done by 12 Jan 2027, based on the last 1 day.",
    );
  });
});

describe("backlogShrinks and netFlowDetail agree", () => {
  const rates = [null, 0, 0.5, 1.55, 2, 2.5, 10, 53, 63, 69, 72, 100];
  const pairs = rates.flatMap((a) => rates.map((c) => [a, c] as const));

  it("always explains a backlog that isn't shrinking", () => {
    for (const [a, c] of pairs) {
      const detail = netFlowDetail(a, c);
      const explained = detail !== null && !detail.startsWith("The backlog shrinks");
      // With no completions there is no net pace to put in a sentence; the headline and badge carry it.
      if (c === 0 && a !== null && a > 0) {
        expect(backlogShrinks(a, c), `${a}, ${c}`).toBe(false);
        continue;
      }
      expect(backlogShrinks(a, c) === false, `${a}, ${c}`).toBe(explained);
    }
    expect(netFlowDetail(1.55, 2)).toBe(
      "Arrivals keep pace with completions in this period, so the backlog isn't shrinking.",
    );
  });

  it("is silent when the pace is unknown", () => {
    // One way only: a known shrinking pace may also be silent (arrivals well below completions).
    for (const [a, c] of pairs) {
      if (backlogShrinks(a, c) === null) expect(netFlowDetail(a, c), `${a}, ${c}`).toBeNull();
    }
    expect(netFlowDetail(1, 2)).toBeNull();
  });

  it("treats a net of exactly 0.5 as shrinking and just under as not", () => {
    expect(backlogShrinks(10, 10.5)).toBe(true);
    expect(backlogShrinks(10, 10.49)).toBe(false);
  });
});

describe("netPace", () => {
  const today = new Date("2026-12-08T12:00:00Z");

  it("gives the weeks and the month the backlog takes at the net pace", () => {
    expect(netPace(225, 64, 70.5, today)).toEqual({ weeks: 35, date: "~Aug 2027" });
    expect(netPace(3, 64, 70, today)).toEqual({ weeks: 1, date: "~Dec 2026" });
  });

  it("is null when arrivals are low, nothing remains, a rate is unknown, or the net is too small", () => {
    expect(netPace(225, 30, 70, today)).toBeNull();
    expect(netPace(0, 64, 70, today)).toBeNull();
    expect(netPace(null, 64, 70, today)).toBeNull();
    expect(netPace(225, null, 70, today)).toBeNull();
    expect(netPace(225, 64, null, today)).toBeNull();
    expect(netPace(225, 70, 70.2, today)).toBeNull();
    expect(netPace(225, 0, 0, today)).toBeNull();
  });

  it("captions the weeks", () => {
    expect(netPaceCaption({ weeks: 1, date: "~Dec 2026" })).toBe(
      "at this period's net pace, about 1 week",
    );
  });
});
