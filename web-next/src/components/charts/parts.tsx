import { CartesianGrid, XAxis, YAxis } from "recharts";

import type { ChartConfig } from "@/components/ui/chart";
import { axisTicks, tickDay, type XDomain } from "@/lib/chartData";
import { formatDay } from "@/lib/dates";

/** One series: its key in the data, its legend text and which `--chart-N` token paints it. */
export interface Series {
  key: string;
  label: string;
  token: 1 | 2 | 3 | 4 | 5;
}

export function configOf(series: Series[]): ChartConfig {
  return Object.fromEntries(
    series.map((s) => [s.key, { label: s.label, color: `var(--chart-${s.token})` }]),
  );
}

export const colorOf = (key: string) => `var(--color-${key})`;

/**
 * The tooltip heading for a time point: the full date, year included. Read from the
 * hovered point: shadcn's ChartTooltipContent passes the series label, not the x value.
 */
export function dayLabel(_label: unknown, payload: readonly { payload?: { t?: unknown } }[]) {
  const t = Number(payload[0]?.payload?.t);
  return Number.isFinite(t) ? formatDay(new Date(t).toISOString()) : null;
}

/** Grid plus the shared date x axis and a plain value y axis. */
export function timeAxes(domain: XDomain, yWidth = 36) {
  return [
    <CartesianGrid key="grid" vertical={false} />,
    <XAxis
      key="x"
      dataKey="t"
      type="number"
      scale="time"
      domain={domain}
      ticks={axisTicks(domain)}
      tickFormatter={tickDay}
      tickLine={false}
      padding={{ left: 12, right: 12 }}
    />,
    <YAxis key="y" width={yWidth} tickLine={false} axisLine={false} allowDecimals={false} />,
  ];
}
