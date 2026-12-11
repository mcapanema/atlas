import { Area, ComposedChart, Line, ReferenceLine } from "recharts";

import { RUNUP_DAYS, type Fan } from "@/lib/fan";
import { Frame } from "./frame";
import { colorOf, configOf, dayLabel, timeAxes, unitTooltip, type Series } from "./parts";
import { useChangeMotion } from "./motion";
import { ValuesTable } from "./ValuesTable";

// Bands and the median share one hue: the fan reads as one forecast at three certainties.
const SERIES: Series[] = [
  { key: "done", label: "Finished", token: 4 },
  { key: "p50", label: "P50 path", token: 1 },
  { key: "inner", label: "P15–P85", token: 1 },
  { key: "outer", label: "P5–P95", token: 1 },
];
const TOOLTIP: Series[] = SERIES.slice(0, 2);

// The key, in reading order. Band swatches match the bands' fill opacity.
const KEY = [
  { text: `Finished, last ${RUNUP_DAYS} days`, swatch: "h-0.5 bg-chart-4" },
  { text: "Median path", swatch: "h-0.5 bg-chart-1" },
  { text: "P15–P85 (darker band)", swatch: "h-2.5 bg-chart-1/30" },
  { text: "P5–P95 (lighter band)", swatch: "h-2.5 bg-chart-1/15" },
];

/** Marks on one day share a line: "P85 · P95". */
function mergedMarks(marks: Fan["marks"]) {
  const byDay = new Map<number, string[]>();
  for (const m of marks) byDay.set(m.t, [...(byDay.get(m.t) ?? []), m.text]);
  return [...byDay].map(([t, texts]) => ({ t, text: texts.join(" · ") }));
}

function Key() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {KEY.map((k) => (
        <li key={k.text} className="flex items-center gap-1.5">
          <span aria-hidden className={`w-3 shrink-0 rounded-xs ${k.swatch}`} />
          {k.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * The completion forecast as a fan: finished work so far, then the remaining work's
 * finish dates spreading as nested bands, P15–P85 inside P5–P95, around the median path,
 * with dashed lines on the P50, P85 and P95 finish days.
 * The Atlas signature: honest uncertainty drawn as width, not hidden in a single date.
 */
export function ForecastFan({ fan, label }: { fan: Fan | null; label: string }) {
  const motion = useChangeMotion();
  if (!fan) return null;
  return (
    <div className="flex flex-col gap-2">
      <Frame label={label} config={configOf(SERIES)} xKind="time" domain={fan.domain}>
        <ComposedChart data={fan.rows} margin={{ top: 36, right: 8, left: 0, bottom: 0 }}>
          {timeAxes(fan.domain, "Items finished")}
          {unitTooltip(TOOLTIP, "item", dayLabel)}
          <ReferenceLine y={fan.target} stroke="var(--border)" strokeDasharray="3 3" />
          <Area
            dataKey="outer"
            type="linear"
            stroke="none"
            fill={colorOf("outer")}
            fillOpacity={0.15}
            tooltipType="none"
            activeDot={false}
            {...motion}
          />
          <Area
            dataKey="inner"
            type="linear"
            stroke="none"
            fill={colorOf("inner")}
            fillOpacity={0.3}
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
          {mergedMarks(fan.marks).map((m, i) => (
            <ReferenceLine
              key={m.text}
              x={m.t}
              stroke="var(--foreground)"
              strokeDasharray="4 3"
              // Above the plot, staggered in two rows so close finish days never overlap.
              label={{
                value: m.text,
                position: "top",
                offset: 4 + (i % 2) * 14,
                fill: "var(--foreground)",
                fontSize: 12,
              }}
            />
          ))}
        </ComposedChart>
      </Frame>
      <ValuesTable label={label} rows={fan.rows} series={SERIES} first="Day" />
      <Key />
    </div>
  );
}
