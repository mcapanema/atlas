import { Line, LineChart } from "recharts";

import { ChartLegend, ChartLegendContent } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import {
  colorOf,
  configOf,
  dayLabel,
  timeAxes,
  unitTooltip,
  type Series,
  type Unit,
} from "./parts";
import { useChangeMotion } from "./motion";
import { ValuesTable } from "./ValuesTable";

/**
 * Lines on the shared date axis; the second and later lines are dashed so colour is never the
 * only cue. `points` draws straight segments with a dot per value: sparse samples, not a curve.
 */
export function LineSeries({
  label,
  data,
  series,
  domain,
  yTitle,
  unit = "item",
  legend = false,
  points = false,
  curve = "monotone",
}: {
  label: string;
  data: object[];
  series: Series[];
  domain: XDomain;
  yTitle: string;
  unit?: Unit;
  legend?: boolean;
  points?: boolean;
  /** "linear" for counts: a smooth curve between whole numbers implies values that never existed. */
  curve?: "monotone" | "linear";
}) {
  const motion = useChangeMotion();
  return (
    <>
      <Frame label={label} config={configOf(series)} xKind="time" domain={domain}>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          {timeAxes(domain, yTitle)}
          {unitTooltip(series, unit, dayLabel)}
          {legend ? <ChartLegend content={<ChartLegendContent />} /> : null}
          {series.map((s, i) => (
            <Line
              key={s.key}
              dataKey={s.key}
              type={points ? "linear" : curve}
              stroke={colorOf(s.key)}
              strokeWidth={2}
              strokeDasharray={i === 0 ? undefined : "5 4"}
              dot={points ? { r: 3 } : false}
              activeDot={{ r: 4 }}
              connectNulls
              {...motion}
            />
          ))}
        </LineChart>
      </Frame>
      <ValuesTable label={label} rows={data} series={series} first="Day" />
    </>
  );
}
