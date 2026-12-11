import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MetricsFilters } from "@/api/metrics";
import { PeriodControl } from "./FilterControls";

async function pickCustom(filters: MetricsFilters) {
  const onChange = vi.fn();
  render(<PeriodControl filters={filters} onChange={onChange} />);
  fireEvent.click(screen.getByRole("combobox", { name: "Analysis period" }));
  const option = await screen.findByRole("option", { name: "Custom range" });
  fireEvent.pointerDown(option);
  fireEvent.mouseUp(option);
  fireEvent.click(option);
  return onChange;
}

describe("PeriodControl custom seed", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 local: toISOString would name the next day east of UTC.
    vi.setSystemTime(new Date(2026, 11, 7, 23, 30));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("custom starts with the preset's length", async () => {
    expect(await pickCustom({})).toHaveBeenCalledWith(
      expect.objectContaining({ start: "2026-11-08", end: "2026-12-07" }),
    );
  });

  it("custom from 90 days keeps 90", async () => {
    expect(await pickCustom({ windowDays: 90 })).toHaveBeenCalledWith(
      expect.objectContaining({ start: "2026-09-09", end: "2026-12-07" }),
    );
  });
});

describe("PeriodControl custom range bounds", () => {
  afterEach(cleanup);
  const range = { start: "2026-11-05", end: "2026-12-05" };

  it("moves the end with a start typed past it, instead of dropping the change", () => {
    const onChange = vi.fn();
    render(<PeriodControl filters={range} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Range start"), { target: { value: "2026-12-09" } });
    expect(onChange).toHaveBeenCalledWith({ start: "2026-12-09", end: "2026-12-09" });
  });

  it("moves the start with an end typed before it", () => {
    const onChange = vi.fn();
    render(<PeriodControl filters={range} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Range end"), { target: { value: "2026-11-01" } });
    expect(onChange).toHaveBeenCalledWith({ start: "2026-11-01", end: "2026-11-01" });
  });
});
