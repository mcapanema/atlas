import { Bar, ComposedChart, Line } from "recharts";

import {
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import { colorOf, configOf, dayLabel, timeAxes, type Series } from "./parts";

/**
 * Bars on the shared date axis, optionally with one line over them (bugs
 * created against completed). The line has point markers, so the two marks
 * differ in form, not only colour.
 */
export function BarSeries({
  label,
  data,
  bar,
  line,
  domain,
  legend = false,
}: {
  label: string;
  data: object[];
  bar: Series;
  line?: Series;
  domain: XDomain;
  legend?: boolean;
}) {
  const series = line ? [bar, line] : [bar];
  return (
    <Frame label={label} config={configOf(series)} domain={domain}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {timeAxes(domain)}
        <ChartTooltip content={<ChartTooltipContent labelFormatter={dayLabel} />} />
        {legend ? <ChartLegend content={<ChartLegendContent />} /> : null}
        <Bar
          dataKey={bar.key}
          fill={colorOf(bar.key)}
          radius={[4, 4, 0, 0]}
          maxBarSize={20}
          isAnimationActive={false}
        />
        {line ? (
          <Line
            dataKey={line.key}
            type="monotone"
            stroke={colorOf(line.key)}
            strokeWidth={2}
            dot={{ r: 3, fill: colorOf(line.key) }}
            isAnimationActive={false}
          />
        ) : null}
      </ComposedChart>
    </Frame>
  );
}
