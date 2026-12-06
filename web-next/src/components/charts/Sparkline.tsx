import { Line, LineChart, ReferenceDot } from "recharts";

import { ChartContainer } from "@/components/ui/chart";
import { colorOf, sentenceTooltip } from "./parts";

export interface SparkPoint {
  t: number;
  value: number;
}

/** A tiny trend line with its latest point marked and one sentence on hover. */
export function Sparkline({
  points,
  label,
  describe,
}: {
  points: SparkPoint[];
  label: string;
  describe: (p: SparkPoint) => string;
}) {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  return (
    <ChartContainer
      config={{ value: { label, color: "var(--chart-4)" } }}
      role="img"
      aria-label={label}
      className="aspect-auto h-10 w-full"
    >
      <LineChart data={points} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
        <Line
          type="linear"
          dataKey="value"
          stroke={colorOf("value")}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        <ReferenceDot x={last.t} y={last.value} r={3} fill="var(--chart-1)" stroke="none" />
        {sentenceTooltip(describe)}
      </LineChart>
    </ChartContainer>
  );
}
