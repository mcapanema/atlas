import { Area, ComposedChart, Line, ReferenceLine } from "recharts";

import type { Fan } from "@/lib/fan";
import { Frame } from "./frame";
import { colorOf, configOf, dayLabel, timeAxes, unitTooltip, type Series } from "./parts";
import { useChangeMotion } from "./motion";

// Bands and the median share one hue: the fan reads as one forecast at three certainties.
const SERIES: Series[] = [
  { key: "done", label: "Finished", token: 4 },
  { key: "p50", label: "P50 path", token: 1 },
  { key: "inner", label: "P15–P85", token: 1 },
  { key: "outer", label: "P5–P95", token: 1 },
];
const TOOLTIP: Series[] = SERIES.slice(0, 2);

/**
 * The completion forecast as a fan: finished work so far, then the remaining work's
 * finish dates spreading as nested bands, P15–P85 inside P5–P95, around the median path.
 * The Atlas signature: honest uncertainty drawn as width, not hidden in a single date.
 */
export function ForecastFan({ fan, label }: { fan: Fan | null; label: string }) {
  const motion = useChangeMotion();
  if (!fan) return null;
  return (
    <Frame label={label} config={configOf(SERIES)} xKind="time" domain={fan.domain}>
      <ComposedChart data={fan.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {timeAxes(fan.domain, "Items finished")}
        {unitTooltip(TOOLTIP, "item", dayLabel)}
        <ReferenceLine y={fan.target} stroke="var(--border)" strokeDasharray="3 3" />
        <Area
          dataKey="outer"
          type="linear"
          stroke="none"
          fill={colorOf("outer")}
          fillOpacity={0.14}
          tooltipType="none"
          activeDot={false}
          {...motion}
        />
        <Area
          dataKey="inner"
          type="linear"
          stroke="none"
          fill={colorOf("inner")}
          fillOpacity={0.28}
          tooltipType="none"
          activeDot={false}
          {...motion}
        />
        <Line
          dataKey="p50"
          type="linear"
          stroke={colorOf("p50")}
          strokeWidth={2}
          dot={false}
          {...motion}
        />
        <Line
          dataKey="done"
          type="linear"
          stroke={colorOf("done")}
          strokeWidth={2}
          dot={false}
          connectNulls
          {...motion}
        />
      </ComposedChart>
    </Frame>
  );
}
