import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";

import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { DistributionMark, DistributionRow } from "@/lib/chartData";
import { Frame } from "./frame";
import { colorOf, configOf } from "./parts";

/** A histogram on labelled bins with dashed, worded reference lines (P50, P85, Target). */
export function Distribution({
  label,
  rows,
  marks,
  seriesLabel,
}: {
  label: string;
  rows: DistributionRow[];
  marks: DistributionMark[];
  seriesLabel: string;
}) {
  const series = [{ key: "count", label: seriesLabel, token: 1 as const }];
  return (
    <Frame label={label} config={configOf(series)}>
      <BarChart data={rows} margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} interval="preserveStartEnd" minTickGap={16} />
        <YAxis width={36} tickLine={false} axisLine={false} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar
          dataKey="count"
          fill={colorOf("count")}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
        {marks.map((m) => (
          <ReferenceLine
            key={m.text}
            x={m.at}
            stroke="var(--foreground)"
            strokeDasharray="4 3"
            label={{ value: m.text, position: "top", fill: "var(--foreground)", fontSize: 12 }}
          />
        ))}
      </BarChart>
    </Frame>
  );
}
