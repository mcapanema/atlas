import { Line, LineChart } from "recharts";

import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { colorOf, sentenceTooltip } from "./parts";

export interface SparkPoint {
  t: number;
  value: number;
  /** A second series (P85 beside a P50): drawn only when every point has one. */
  value2?: number;
}

// One series: the de-emphasis hue with the latest point in the accent. Two: P50 accent, P85 amber,
// the same tokens as the lead time trend chart, each marking its own latest point.
const ONE: ChartConfig = { value: { color: "var(--chart-4)" } };
const TWO: ChartConfig = {
  value: { color: "var(--chart-1)" },
  value2: { color: "var(--chart-2)" },
};

function lastDot(lastIndex: number, fill: string) {
  // A ReferenceDot needs axes to place itself, and a sparkline has none: mark the last point here.
  return ({ index, cx, cy }: { index: number; cx?: number; cy?: number }) =>
    index === lastIndex ? (
      <circle key="last" cx={cx} cy={cy} r={3} fill={fill} stroke="none" />
    ) : (
      <g key={index} />
    );
}

/** A tiny trend line (or two) with its latest point marked and one sentence on hover. */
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
  const pair = points.every((p) => p.value2 !== undefined);
  return (
    <ChartContainer
      config={pair ? TWO : ONE}
      role="img"
      aria-label={label}
      className="aspect-auto h-10 w-full"
    >
      <LineChart
        data={points}
        margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
        accessibilityLayer={false}
      >
        <Line
          type="linear"
          dataKey="value"
          stroke={colorOf("value")}
          strokeWidth={2}
          dot={lastDot(lastIndex, "var(--chart-1)")}
          isAnimationActive={false}
        />
        {pair && (
          <Line
            type="linear"
            dataKey="value2"
            stroke={colorOf("value2")}
            strokeWidth={2}
            dot={lastDot(lastIndex, "var(--chart-2)")}
            isAnimationActive={false}
          />
        )}
        {sentenceTooltip(describe, 44)}
      </LineChart>
    </ChartContainer>
  );
}
