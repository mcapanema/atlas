import type { ReactNode } from "react";
import { CartesianGrid, XAxis, YAxis } from "recharts";

import { FigureValue } from "@/components/team/FigureValue";
import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { axisTicks, tickDay, type XDomain } from "@/lib/chartData";
import { formatDay } from "@/lib/dates";
import { BandCursor } from "./BandCursor";

/** One series: its key in the data, its legend text and which `--chart-N` token paints it. */
export interface Series {
  key: string;
  label: string;
  token: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** A context band, filled lightly so the bands that carry the signal stay in front. */
  quiet?: boolean;
}

export function configOf(series: Series[]): ChartConfig {
  return Object.fromEntries(
    series.map((s) => [s.key, { label: s.label, color: `var(--chart-${s.token})` }]),
  );
}

export const colorOf = (key: string) => `var(--color-${key})`;

/** What a chart's values count. */
export type Unit = "item" | "day";

/** "12 items", "1 day", "3.4 days". */
export function withUnit(value: number, unit: Unit): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} ${unit}${value === 1 ? "" : "s"}`;
}

/**
 * The tooltip heading for a time point: the row's own `heading` when it has one
 * (a bucket: "Week to 22 Nov 2026"), else its full date, year included. Read from
 * the hovered point: shadcn's ChartTooltipContent passes the series label, not the x value.
 */
export function dayLabel(
  _label: unknown,
  payload: readonly { payload?: { t?: unknown; heading?: unknown } }[],
) {
  const row = payload[0]?.payload;
  if (typeof row?.heading === "string") return row.heading;
  const t = Number(row?.t);
  return Number.isFinite(t) ? formatDay(new Date(t).toISOString()) : null;
}

// Static class names per token, so Tailwind sees them.
const SWATCH = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
  "bg-chart-6",
  "bg-chart-7",
];

/** The background class that paints a series' swatch. */
export const swatchOf = (s: Series) => SWATCH[s.token - 1];

/**
 * The shared tooltip: a heading (`dayLabel` for dated points, else the x label), then
 * one row per series with its swatch, name and value with its unit. `stacked` lists
 * rows top band first, as the chart stacks them; `bands` shades the hovered band of
 * a bar chart with that many bars.
 */
export function unitTooltip(
  series: Series[],
  unit: Unit,
  heading?: typeof dayLabel,
  { stacked = false, bands }: { stacked?: boolean; bands?: number } = {},
) {
  const row = (value: unknown, _name: unknown, item: { dataKey?: unknown }): ReactNode => {
    const s = series.find((x) => x.key === item.dataKey);
    if (!s) return null;
    return (
      <>
        <div className={`size-2.5 shrink-0 rounded-xs ${swatchOf(s)}`} />
        <div className="flex flex-1 items-center justify-between gap-4 leading-none">
          <span className="text-muted-foreground">{s.label}</span>
          <span className="font-mono font-medium text-foreground tabular-nums">
            <FigureValue text={withUnit(Number(value), unit)} />
          </span>
        </div>
      </>
    );
  };
  return (
    <ChartTooltip
      key="tooltip"
      cursor={bands === undefined ? undefined : <BandCursor count={bands} />}
      content={(props) => (
        <ChartTooltipContent
          active={props.active}
          label={props.label}
          payload={stacked ? [...(props.payload ?? [])].reverse() : props.payload}
          labelFormatter={heading}
          formatter={row}
        />
      )}
    />
  );
}

/**
 * A tooltip that is one sentence about the hovered row, no heading or swatch.
 * `above` lifts it clear of a chart too small to share space with it (a sparkline).
 */
export function sentenceTooltip<Row>(describe: (row: Row) => string, above?: number) {
  return (
    <ChartTooltip
      key="tooltip"
      position={above === undefined ? undefined : { y: -above }}
      allowEscapeViewBox={above === undefined ? undefined : { x: false, y: true }}
      content={
        <ChartTooltipContent
          hideLabel
          hideIndicator
          // A sentence wraps: one line ran past a phone's edge.
          className="max-w-60 whitespace-normal"
          formatter={(_v, _n, item) => describe(item.payload as Row)}
        />
      }
    />
  );
}

const TITLE = { fill: "var(--muted-foreground)", fontSize: 12 };

/** A value y axis whose title says what it counts. */
export function yAxis(title: string) {
  return (
    <YAxis
      key="y"
      width={52}
      tickLine={false}
      axisLine={false}
      tickMargin={4}
      allowDecimals={false}
      label={{ value: title, angle: -90, position: "insideLeft", textAnchor: "middle", ...TITLE }}
    />
  );
}

const grid = <CartesianGrid key="grid" vertical={false} />;

/** Grid plus the shared date x axis and a titled value y axis. */
export function timeAxes(domain: XDomain, title: string) {
  return [
    grid,
    <XAxis
      key="x"
      dataKey="t"
      type="number"
      scale="time"
      domain={domain}
      ticks={axisTicks(domain)}
      tickFormatter={tickDay}
      tickLine={false}
      tickMargin={8}
      padding={{ left: 12, right: 12 }}
    />,
    yAxis(title),
  ];
}

/** Grid plus one band per row (its `label`, titled when given) and a titled value y axis. */
export function bandAxes(title: string, xTitle?: string) {
  return [
    grid,
    <XAxis
      key="x"
      dataKey="label"
      tickLine={false}
      tickMargin={8}
      interval="preserveStartEnd"
      minTickGap={16}
      height={xTitle ? 44 : 30}
      label={xTitle ? { value: xTitle, position: "insideBottom", ...TITLE } : undefined}
    />,
    yAxis(title),
  ];
}
