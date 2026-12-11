import { Area, AreaChart } from "recharts";

import { ChartLegend, ChartLegendContent } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import { colorOf, configOf, dayLabel, timeAxes, unitTooltip, type Series } from "./parts";
import { useChangeMotion } from "./motion";
import { ValuesTable } from "./ValuesTable";

/**
 * Solid stacked areas, first series at the bottom. Each band is a distinct hue
 * with its own stroke and the legend names it, so no band is told apart by tint alone.
 */
export function AreaStack({
  label,
  data,
  series,
  domain,
  yTitle,
  legend = true,
}: {
  label: string;
  data: object[];
  series: Series[];
  domain: XDomain;
  yTitle: string;
  /** Off when the caller draws its own legend, such as toggle chips. */
  legend?: boolean;
}) {
  const motion = useChangeMotion();
  return (
    <>
      <Frame label={label} config={configOf(series)} xKind="time" domain={domain}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          {timeAxes(domain, yTitle)}
          {unitTooltip(series, "item", dayLabel, { stacked: true })}
          {legend ? (
            <ChartLegend
              verticalAlign="top"
              align="right"
              content={<ChartLegendContent verticalAlign="top" className="justify-end" />}
            />
          ) : null}
          {series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              stackId="flow"
              type="monotone"
              stroke={colorOf(s.key)}
              strokeWidth={1.5}
              fill={colorOf(s.key)}
              fillOpacity={s.quiet ? 0.3 : 0.85}
              {...motion}
            />
          ))}
        </AreaChart>
      </Frame>
      <ValuesTable label={label} rows={data} series={series} first="Day" />
    </>
  );
}
