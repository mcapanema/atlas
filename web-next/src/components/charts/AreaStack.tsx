import { Area, AreaChart } from "recharts";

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
 * Stacked areas, first series at the bottom. Each band carries a full-strength
 * stroke and the legend names it, so no band is told apart by tint alone.
 */
export function AreaStack({
  label,
  data,
  series,
  domain,
}: {
  label: string;
  data: object[];
  series: Series[];
  domain: XDomain;
}) {
  return (
    <Frame label={label} config={configOf(series)} domain={domain}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {timeAxes(domain)}
        <ChartTooltip content={<ChartTooltipContent labelFormatter={dayLabel} />} />
        <ChartLegend content={<ChartLegendContent />} />
        {series.map((s) => (
          <Area
            key={s.key}
            dataKey={s.key}
            stackId="flow"
            type="stepAfter"
            stroke={colorOf(s.key)}
            strokeWidth={2}
            fill={colorOf(s.key)}
            fillOpacity={0.3}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </Frame>
  );
}
