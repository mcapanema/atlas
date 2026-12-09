import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { AreaStack } from "./AreaStack";
import { LineSeries } from "./LineSeries";
import { ValuesTable } from "./ValuesTable";

const t = Date.parse("2026-12-03T00:00:00Z");

it("reads a daily series by day, and a band as its two ends", () => {
  render(
    <ValuesTable
      label="Forecast"
      first="Day"
      rows={[{ t, done: 4, inner: [10, 14] }]}
      series={[
        { key: "done", label: "Finished", token: 4 },
        { key: "inner", label: "P15–P85", token: 1 },
      ]}
    />,
  );
  const table = screen.getByRole("table", { name: "Forecast" });
  expect(table.parentElement).toHaveClass("sr-only");
  expect(within(table).getByRole("columnheader", { name: "Day" })).toBeInTheDocument();
  expect(within(table).getByRole("rowheader", { name: "3 Dec 2026" })).toBeInTheDocument();
  expect(within(table).getByRole("cell", { name: "10–14" })).toBeInTheDocument();
});

it.each([
  ["LineSeries", LineSeries],
  ["AreaStack", AreaStack],
] as const)("%s carries its values for a screen reader", (_, Chart) => {
  render(
    <Chart
      label="WIP over time"
      data={[{ t, wip: 9 }]}
      series={[{ key: "wip", label: "WIP", token: 1 }]}
      domain={[t, t + 86_400_000]}
      yTitle="Items"
    />,
  );
  const table = screen.getByRole("table", { name: "WIP over time" });
  expect(within(table).getByRole("cell", { name: "9" })).toBeInTheDocument();
});
