import { Line, LineChart } from "recharts";

import { ChartContainer } from "@/components/ui/chart";
import { colorOf, sentenceTooltip } from "./parts";

export interface SparkPoint {
  t: number;
  value: number;
}

/** A tiny trend line with its latest point marked and one sentence on hover. */
export function Sparkline<P extends SparkPoint>({
  points,
  label,
  describe,
}: {
  /** Extra fields ride along to `describe`, which hovers the whole point. */
  points: P[];
  label: string;
  describe: (p: P) => string;
}) {
  if (points.length < 2) return null;
  const lastIndex = points.length - 1;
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
          // A ReferenceDot needs axes to place itself, and a sparkline has none: mark the last point here.
          dot={({ index, cx, cy }: { index: number; cx?: number; cy?: number }) =>
            index === lastIndex ? (
              <circle key="last" cx={cx} cy={cy} r={3} fill="var(--chart-1)" stroke="none" />
            ) : (
              <g key={index} />
            )
          }
          isAnimationActive={false}
        />
        {sentenceTooltip(describe)}
      </LineChart>
    </ChartContainer>
  );
}
