import { Bar, Cell, ComposedChart, Line } from "recharts";

import { ChartLegend, ChartLegendContent } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import { bandAxes, colorOf, configOf, dayLabel, unitTooltip, type Series } from "./parts";
import { useChangeMotion } from "./motion";
import { ValuesTable } from "./ValuesTable";

/**
 * One band per bucket (rows carry `label` and `t`), optionally with one line
 * over the bars (bugs created against completed). The line has point markers,
 * so the two marks differ in form, not only colour. The bands are the window's
 * buckets, so `domain` still names the window the chart covers.
 */
export function BarSeries({
  label,
  data,
  bar,
  line,
  domain,
  yTitle,
  legend = false,
}: {
  label: string;
  data: object[];
  bar: Series;
  line?: Series;
  domain: XDomain;
  yTitle: string;
  legend?: boolean;
}) {
  const motion = useChangeMotion();
  const series = line ? [bar, line] : [bar];
  const chart = (
    <Frame label={label} config={configOf(series)} xKind="category" domain={domain}>
      <ComposedChart
        data={data}
        barCategoryGap="20%"
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        {bandAxes(yTitle)}
        {unitTooltip(series, "item", dayLabel, { bands: data.length })}
        {legend ? <ChartLegend content={<ChartLegendContent />} /> : null}
        <Bar dataKey={bar.key} fill={colorOf(bar.key)} radius={[4, 4, 0, 0]} {...motion}>
          {/* A bucket shorter than its neighbours is faded and dashed-outlined: its bar is not comparable. */}
          {(data as { partial?: boolean }[]).map((row, i) => (
            <Cell
              key={i}
              fillOpacity={row.partial ? 0.25 : 1}
              stroke={row.partial ? colorOf(bar.key) : undefined}
              strokeDasharray={row.partial ? "3 2" : undefined}
            />
          ))}
        </Bar>
        {line ? (
          <Line
            dataKey={line.key}
            type="linear"
            stroke={colorOf(line.key)}
            strokeWidth={2}
            dot={{ r: 3, fill: colorOf(line.key) }}
            activeDot={{ r: 4 }}
            {...motion}
          />
        ) : null}
      </ComposedChart>
    </Frame>
  );
  return (
    <>
      {chart}
      <ValuesTable label={label} rows={data} series={series} />
    </>
  );
}
