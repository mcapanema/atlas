import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MetricsFilters } from "../api/metrics";
import { mockMetricsFetch, statesFixture } from "../test/fixtures";
import { renderWithClient } from "../test/render";
import { MetricsFilterBar } from "./MetricsFilterBar";

function openSelect(label: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
}

describe("MetricsFilterBar", () => {
  beforeEach(() => mockMetricsFetch());
  afterEach(() => vi.restoreAllMocks());

  it("adds no wrapping box of its own, so the caller's row wraps each control", () => {
    const { container } = renderWithClient(<MetricsFilterBar filters={{}} onChange={vi.fn()} />);

    expect(container.querySelector(".ant-space")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Analysis period" })).toBeInTheDocument();
  });

  it("emits a preset window change", () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    openSelect("Analysis period");
    fireEvent.click(screen.getByText("Last 90 days"));
    expect(onChange).toHaveBeenCalledWith({ windowDays: 90 });
  });

  it("emits the 14-day preset", () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    openSelect("Analysis period");
    fireEvent.click(screen.getByText("Last 14 days"));
    expect(onChange).toHaveBeenCalledWith({ windowDays: 14 });
  });

  it("shows a 14-day window from the URL as its preset label", () => {
    renderWithClient(<MetricsFilterBar filters={{ windowDays: 14 }} onChange={vi.fn()} />);
    expect(screen.getByTitle("Last 14 days")).toBeInTheDocument();
  });

  it("switches to a custom range seeded with the last 30 days", () => {
    const onChange = vi.fn<(filters: MetricsFilters) => void>();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    openSelect("Analysis period");
    fireEvent.click(screen.getByText("Custom range"));
    const next = onChange.mock.calls[0][0];
    expect(next.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(next.end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("shows the range picker only when a range is active", () => {
    const { rerender } = renderWithClient(<MetricsFilterBar filters={{}} onChange={vi.fn()} />);
    expect(screen.queryByLabelText("Custom date range")).toBeNull();
    rerender(
      <MetricsFilterBar filters={{ start: "2026-06-01", end: "2026-06-30" }} onChange={vi.fn()} />,
    );
    expect(screen.getByLabelText("Custom date range")).toBeInTheDocument();
  });

  it("emits type filters", () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    openSelect("Work item types");
    fireEvent.click(screen.getByTitle("bug"));
    expect(onChange).toHaveBeenCalledWith({ types: ["bug"] });
  });

  it("clears type filters back to undefined", () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{ types: ["bug"] }} onChange={onChange} />);
    // antd >= 6.6 renders the clear affordance as <button aria-label="Clear">
    // and clears on click (not mouseDown).
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith({ types: undefined });
  });

  it("emits excluded state tags", () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Excluded states" });
    fireEvent.mouseDown(input);
    fireEvent.change(input, { target: { value: "canceled," } });
    expect(onChange).toHaveBeenCalledWith({ excludeStates: ["canceled"] });
  });

  it("emits a custom range once both dates are picked", () => {
    const onChange = vi.fn();
    renderWithClient(
      <MetricsFilterBar filters={{ start: "2026-06-01", end: "2026-06-30" }} onChange={onChange} />,
    );
    const startInput = screen.getByPlaceholderText("Start date");
    const endInput = screen.getByPlaceholderText("End date");
    fireEvent.mouseDown(startInput);
    fireEvent.focus(startInput);
    fireEvent.change(startInput, { target: { value: "05-06-2026" } });
    fireEvent.keyDown(startInput, { key: "Enter" });
    fireEvent.change(endInput, { target: { value: "20-06-2026" } });
    fireEvent.keyDown(endInput, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith({ start: "2026-06-05", end: "2026-06-20" });
  });

  it("offers the scope's states as selectable exclude options", async () => {
    const onChange = vi.fn();
    renderWithClient(
      <MetricsFilterBar filters={{}} scope={{ teamId: "t1" }} onChange={onChange} />,
    );
    openSelect("Excluded states");

    await waitFor(() => expect(screen.getByTitle(statesFixture[0])).toBeInTheDocument());
    for (const state of statesFixture) {
      expect(screen.getByTitle(state)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByTitle("trash"));

    expect(onChange).toHaveBeenCalledWith({ excludeStates: ["trash"] });
  });

  it("still accepts a typed state that is not in the fetched options", async () => {
    const onChange = vi.fn();
    renderWithClient(<MetricsFilterBar filters={{}} onChange={onChange} />);
    const input = screen.getByRole("combobox", { name: "Excluded states" });

    fireEvent.change(input, { target: { value: "wontfix" } });
    await waitFor(() => expect(screen.getByTitle("wontfix")).toBeInTheDocument());
    fireEvent.click(screen.getByTitle("wontfix"));

    expect(onChange).toHaveBeenCalledWith({ excludeStates: ["wontfix"] });
  });
});
