import { render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { whole } from "@/test/whole";
import { dayLabel, sentenceTooltip, unitTooltip, withUnit } from "./parts";

type Formatter = (value: unknown, name: unknown, item: object) => ReactNode;

type Content = ReactElement<{ formatter: Formatter; payload?: { dataKey: string }[] }>;

/** The ChartTooltipContent a tooltip element renders for these hovered rows. */
const contentOf = (tooltip: ReactElement, payload: { dataKey: string }[] = []): Content => {
  const content = (tooltip.props as { content: Content | ((p: object) => Content) }).content;
  return typeof content === "function" ? content({ active: true, payload }) : content;
};

/** The row formatter a tooltip element hands to ChartTooltipContent. */
const formatterOf = (tooltip: ReactElement) => contentOf(tooltip).props.formatter;

describe("dayLabel", () => {
  // shadcn's ChartTooltipContent hands labelFormatter the series label, not the
  // numeric x value, so the date must come from the hovered point.
  it("reads the date from the hovered point, not the label it is given", () => {
    const t = Date.UTC(2026, 11, 5);
    expect(dayLabel("Arrivals", [{ payload: { t } }])).toBe("5 Dec 2026");
  });

  it("prefers the row's own heading, so a bucket names what it covers", () => {
    const t = Date.UTC(2026, 11, 5);
    expect(dayLabel("Completed", [{ payload: { t, heading: "Week to 5 Dec 2026" } }])).toBe(
      "Week to 5 Dec 2026",
    );
  });

  it("renders nothing rather than throwing when the point has no date", () => {
    expect(dayLabel("Arrivals", [])).toBeNull();
    expect(dayLabel(undefined, [{ payload: {} }])).toBeNull();
  });
});

describe("withUnit", () => {
  it("names the unit with its count", () => {
    expect(withUnit(12, "item")).toBe("12 items");
    expect(withUnit(1, "item")).toBe("1 item");
    expect(withUnit(3.4, "day")).toBe("3.4 days");
    expect(withUnit(3.457, "day")).toBe("3.5 days");
    expect(withUnit(1, "day")).toBe("1 day");
    expect(withUnit(1200, "item")).toBe("1,200 items");
  });
});

describe("tooltips", () => {
  const series = [{ key: "p50", label: "P50", token: 1 as const }];

  it("shows each value with its unit beside the series name", () => {
    const row = formatterOf(unitTooltip(series, "day"));
    render(<>{row(3.4, "p50", { dataKey: "p50" })}</>);
    expect(screen.getByText("P50")).toBeInTheDocument();
    expect(screen.getByText(whole("3.4 days"))).toBeInTheDocument();
    // The number in the figure face, its unit in the text face.
    expect(screen.getByText("days")).toHaveClass("font-sans");
  });

  it("lists a stack's rows top band first, as the chart draws them", () => {
    const rows = [{ dataKey: "done" }, { dataKey: "todo" }];
    const keys = (stacked: boolean) =>
      contentOf(unitTooltip(series, "item", undefined, { stacked }), rows).props.payload?.map(
        (r) => r.dataKey,
      );
    expect(keys(true)).toEqual(["todo", "done"]);
    expect(keys(false)).toEqual(["done", "todo"]);
  });

  it("draws nothing for a key it has no series for", () => {
    const row = formatterOf(unitTooltip(series, "item"));
    expect(row(1, "x", { dataKey: "x" })).toBeNull();
  });

  it("can read as one sentence about the hovered row", () => {
    const row = formatterOf(sentenceTooltip((r: { n: number }) => `${r.n} runs`));
    expect(row(1, "count", { payload: { n: 7 } })).toBe("7 runs");
  });
});
