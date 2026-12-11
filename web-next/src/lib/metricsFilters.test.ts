import { describe, expect, it } from "vitest";

import {
  applyFiltersToSearchParams,
  effectiveFilters,
  filtersFromSearchParams,
  hasActiveFilters,
  itemFilters,
  isRanged,
  periodDays,
  periodText,
  previousPeriod,
  windowLabel,
  windowPhrase,
} from "./metricsFilters";

describe("filtersFromSearchParams", () => {
  it("reads window, types and excluded states", () => {
    const params = new URLSearchParams(
      "team=t1&window=90&types=story,bug&xstates=canceled,duplicate",
    );
    expect(filtersFromSearchParams(params)).toEqual({
      windowDays: 90,
      types: ["story", "bug"],
      excludeStates: ["canceled", "duplicate"],
    });
  });

  it.each(["abc", "0", "3", "6", "9999", "7.5", "-3", "366", "1e1", "0x10", " 7"])(
    "ignores window=%s",
    (value) => {
      expect(filtersFromSearchParams(new URLSearchParams(`window=${value}`))).toEqual({});
    },
  );

  it("reads an integer window from 7 to 365", () => {
    expect(filtersFromSearchParams(new URLSearchParams("window=7"))).toEqual({ windowDays: 7 });
    expect(filtersFromSearchParams(new URLSearchParams("window=14"))).toEqual({ windowDays: 14 });
    expect(filtersFromSearchParams(new URLSearchParams("window=365"))).toEqual({
      windowDays: 365,
    });
  });

  it("reads a custom range only when both bounds are present", () => {
    expect(filtersFromSearchParams(new URLSearchParams("start=2026-06-01&end=2026-06-30"))).toEqual(
      { start: "2026-06-01", end: "2026-06-30" },
    );
    expect(filtersFromSearchParams(new URLSearchParams("start=2026-06-01"))).toEqual({});
  });
});

describe("applyFiltersToSearchParams", () => {
  it("round-trips and preserves unrelated params", () => {
    const params = new URLSearchParams("team=t1&window=30");
    const filters = { start: "2026-06-01", end: "2026-06-30", types: ["bug"] };
    applyFiltersToSearchParams(params, filters);
    expect(params.get("team")).toBe("t1");
    expect(params.get("window")).toBeNull(); // the range replaces the preset
    expect(filtersFromSearchParams(params)).toEqual(filters);
  });

  it("writes a preset and excluded states, and clears what was dropped", () => {
    const params = new URLSearchParams("types=bug&start=2026-06-01&end=2026-06-30");
    applyFiltersToSearchParams(params, { windowDays: 14, excludeStates: ["canceled"] });
    expect(params.toString()).toBe("window=14&xstates=canceled");
  });
});

describe("periodText", () => {
  const window = { window_start: "2026-11-05T00:00:00Z", window_end: "2026-12-05T00:00:00Z" };

  it("names a custom range by its own dates, window or not", () => {
    const filters = { start: "2026-05-01", end: "2026-05-31" };
    expect(periodText(filters, window)).toBe("1 May – 31 May 2026 · 31 days");
    expect(periodText(filters, undefined)).toBe("1 May – 31 May 2026 · 31 days");
  });

  it("a range names its length", () => {
    expect(periodText({ start: "2026-11-08", end: "2026-12-07" }, undefined)).toBe(
      "8 Nov – 7 Dec 2026 · 30 days",
    );
  });

  it("a one-day range says 1 day", () => {
    expect(periodText({ start: "2026-12-07", end: "2026-12-07" }, undefined)).toBe(
      "7 Dec – 7 Dec 2026 · 1 day",
    );
  });

  it("names a preset by the window the API resolved", () => {
    expect(periodText({ windowDays: 30 }, window)).toBe("Last 30 days · 6 Nov – 5 Dec 2026");
    expect(periodText({}, window)).toBe("Last 30 days · 6 Nov – 5 Dec 2026");
  });

  it("names N calendar days ending today, not the N+1 a rolling window touches", () => {
    const week = { window_start: "2026-12-02T20:30:00Z", window_end: "2026-12-09T20:30:00Z" };
    expect(periodText({ windowDays: 7 }, week)).toBe("Last 7 days · 3 Dec – 9 Dec 2026");
  });

  it("names the window on screen while a new period is still loading", () => {
    // The 30-day reading stays up while the 90-day one loads: the label must match it.
    expect(periodText({ windowDays: 90 }, window)).toBe("Last 30 days · 6 Nov – 5 Dec 2026");
  });

  it("is null for a preset until the window is known", () => {
    expect(periodText({}, undefined)).toBeNull();
  });
});

describe("windowLabel / isRanged", () => {
  it("labels a preset in days and a range by its dates", () => {
    expect(windowLabel({ windowDays: 90 })).toBe("90d");
    expect(windowLabel({})).toBe("30d");
    expect(windowLabel({ start: "2026-11-05", end: "2026-12-05" })).toBe("5 Nov – 5 Dec 2026");
  });

  it("is ranged only with both ends", () => {
    expect(isRanged({ start: "2026-11-05", end: "2026-12-05" })).toBe(true);
    expect(isRanged({ start: "2026-11-05" })).toBe(false);
  });
});

describe("hasActiveFilters", () => {
  it("is false on the defaults, including an explicit default window", () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(hasActiveFilters({ windowDays: 30 })).toBe(false);
    expect(hasActiveFilters({ types: [], excludeStates: [] })).toBe(false);
  });

  it("is true for another window, a custom range, a type or an excluded state", () => {
    expect(hasActiveFilters({ windowDays: 90 })).toBe(true);
    expect(hasActiveFilters({ start: "2026-11-05", end: "2026-12-05" })).toBe(true);
    expect(hasActiveFilters({ types: ["bug"] })).toBe(true);
    expect(hasActiveFilters({ excludeStates: ["Done"] })).toBe(true);
  });
});

describe("effectiveFilters", () => {
  it("names the default window when none is chosen", () => {
    expect(effectiveFilters({})).toEqual({ windowDays: 30 });
    expect(effectiveFilters({ windowDays: 7, types: ["bug"] })).toEqual({
      windowDays: 7,
      types: ["bug"],
    });
  });

  it("passes a custom range through unchanged", () => {
    const ranged = { start: "2026-11-05", end: "2026-12-05", types: ["bug"] };
    expect(effectiveFilters(ranged)).toBe(ranged);
  });
});

describe("itemFilters", () => {
  it("keeps only the item filters, never a window or range", () => {
    expect(itemFilters({ windowDays: 7, types: ["bug"], start: "a", end: "b" })).toStrictEqual({
      types: ["bug"],
      excludeStates: undefined,
    });
  });
});

describe("windowPhrase", () => {
  it("says the last N days for a preset, defaulting to the page window", () => {
    expect(windowPhrase({ windowDays: 14 })).toBe("in the last 14 days");
    expect(windowPhrase({})).toBe("in the last 30 days");
  });

  it("names a custom range by its dates, never as a duration", () => {
    expect(windowPhrase({ start: "2026-11-05", end: "2026-12-05" })).toBe(
      "between 5 Nov and 5 Dec 2026",
    );
    expect(windowPhrase({ start: "2025-12-20", end: "2026-01-05" })).toBe(
      "between 20 Dec 2025 and 5 Jan 2026",
    );
  });
});

describe("previous period", () => {
  it("previousPeriod: a 30-day window maps to the 30 calendar days before it", () => {
    expect(previousPeriod({ windowDays: 30, types: ["bug"] }, new Date(2026, 11, 6, 10))).toEqual({
      start: "2026-10-08",
      end: "2026-11-06",
      types: ["bug"],
      excludeStates: undefined,
    });
  });
  it("previousPeriod: a custom range maps to the same-length range before it", () => {
    expect(
      previousPeriod({ start: "2026-11-20", end: "2026-12-05" }, new Date(2026, 11, 6)),
    ).toMatchObject({ start: "2026-11-04", end: "2026-11-19" });
  });
  it("periodDays counts a range inclusively", () => {
    expect(periodDays({ start: "2026-11-20", end: "2026-12-05" })).toBe(16);
    expect(periodDays({ windowDays: 7 })).toBe(7);
  });
});
