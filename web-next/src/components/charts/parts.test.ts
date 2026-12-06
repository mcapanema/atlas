import { describe, expect, it } from "vitest";

import { dayLabel } from "./parts";

describe("dayLabel", () => {
  // shadcn's ChartTooltipContent hands labelFormatter the series label, not the
  // numeric x value, so the date must come from the hovered point.
  it("reads the date from the hovered point, not the label it is given", () => {
    const t = Date.UTC(2026, 11, 5);
    expect(dayLabel("Arrivals", [{ payload: { t } }])).toBe("5 Dec 2026");
  });

  it("renders nothing rather than throwing when the point has no date", () => {
    expect(dayLabel("Arrivals", [])).toBeNull();
    expect(dayLabel(undefined, [{ payload: {} }])).toBeNull();
  });
});
