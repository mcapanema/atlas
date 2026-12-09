import { describe, expect, it } from "vitest";

import { formatDay, formatRange } from "./dates";

describe("formatDay", () => {
  it("uses three-letter months, September included, in UTC", () => {
    expect(formatDay("2026-09-06")).toBe("6 Sep 2026");
    expect(formatDay("2026-12-05T23:30:00Z")).toBe("5 Dec 2026");
  });
});

describe("formatRange", () => {
  it("shows the year once when both ends share it", () => {
    expect(formatRange("2026-11-05", "2026-12-05")).toBe("5 Nov – 5 Dec 2026");
  });

  it("keeps both years across a year boundary", () => {
    expect(formatRange("2025-12-20", "2026-01-10")).toBe("20 Dec 2025 – 10 Jan 2026");
  });

  it("reads calendar dates in UTC", () => {
    expect(formatRange("2026-11-05T00:00:00Z", "2026-12-05T23:30:00Z")).toBe("5 Nov – 5 Dec 2026");
  });
});
