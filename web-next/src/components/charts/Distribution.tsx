import { Bar, BarChart, ReferenceLine } from "recharts";

import type { DistributionMark, DistributionRow } from "@/lib/chartData";
import { Frame } from "./frame";
import { bandAxes, colorOf, configOf, sentenceTooltip, unitTooltip } from "./parts";
import { useChangeMotion } from "./motion";

/**
 * A histogram on labelled bins with dashed, worded reference lines (P50, P85, Target).
 * `describe` swaps the tooltip for one sentence per bar (the forecast's
 * "156 of 2,000 simulations…"); otherwise it reads "12 items" under the bin.
 */
export function Distribution({
  label,
  rows,
  marks,
  seriesLabel,
  yTitle,
  xTitle,
  describe,
}: {
  label: string;
  rows: DistributionRow[];
  marks: DistributionMark[];
  seriesLabel: string;
  yTitle: string;
  xTitle: string;
  describe?: (row: DistributionRow) => string;
}) {
  const motion = useChangeMotion();
  const series = [{ key: "count", label: seriesLabel, token: 1 as const }];
  return (
    <Frame label={label} config={configOf(series)} xKind="category">
      <BarChart data={rows} barCategoryGap="20%" margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
        {bandAxes(yTitle, xTitle)}
        {describe ? sentenceTooltip(describe) : unitTooltip(series, "item")}
        <Bar dataKey="count" fill={colorOf("count")} radius={[4, 4, 0, 0]} {...motion} />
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
