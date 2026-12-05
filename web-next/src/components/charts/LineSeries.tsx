import { Line, LineChart } from "recharts";

import {
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import { colorOf, configOf, dayLabel, timeAxes, type Series } from "./parts";

/** Lines on the shared date axis; the second and later lines are dashed so colour is never the only cue. */
export function LineSeries({
  label,
  data,
  series,
  domain,
  legend = false,
}: {
  label: string;
  data: object[];
  series: Series[];
  domain: XDomain;
  legend?: boolean;
}) {
  return (
    <Frame label={label} config={configOf(series)} domain={domain}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {timeAxes(domain)}
        <ChartTooltip content={<ChartTooltipContent labelFormatter={dayLabel} />} />
        {legend ? <ChartLegend content={<ChartLegendContent />} /> : null}
        {series.map((s, i) => (
          <Line
            key={s.key}
            dataKey={s.key}
            type="monotone"
            stroke={colorOf(s.key)}
            strokeWidth={2}
            strokeDasharray={i === 0 ? undefined : "5 4"}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </Frame>
  );
}
