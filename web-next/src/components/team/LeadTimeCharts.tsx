import type { LeadTimeDistribution } from "@/api/metrics";
import type { MetricSnapshot } from "@/api/snapshots";
import { Distribution } from "@/components/charts/Distribution";
import { LineSeries } from "@/components/charts/LineSeries";
import {
  leadTimeRows,
  leadTimeTooltip,
  MIN_TREND_POINTS,
  percentileMarks,
  trendRows,
  windowDomain,
} from "@/lib/chartData";
import { formatSeconds } from "@/lib/duration";
import { firstSentence } from "@/lib/firstSentence";
import { STATS_WINDOW_DAYS } from "@/lib/windows";
import { ChartCard, ChartEmpty, ChartGroup } from "./ChartCard";

const TREND_HELP =
  "Each day's P50 and P85 lead time over the 30 days before it, so it can differ from the Lead time figures, which cover only the selected period. From saved daily snapshots.";

const DIST_HELP =
  "How many completed items fell into each lead-time bucket. A long right tail means a few items took far longer than typical. The dashed lines mark the exact P50 and P85 over this chart's window.";

/** The lead-time histogram and the snapshot trend. The trend needs three points (F12). */
export function LeadTimeCharts({
  distribution,
  snapshots,
  chartLabel,
}: {
  distribution: LeadTimeDistribution;
  snapshots: MetricSnapshot[];
  chartLabel: string;
}) {
  const label = `Lead time distribution (${chartLabel})`;
  // Saved snapshots span every day we've kept; draw only those inside this chart's period.
  const from = distribution.window_start.slice(0, 10);
  const to = distribution.window_end.slice(0, 10);
  const points = trendRows(snapshots.filter((s) => s.captured_on >= from && s.captured_on <= to));
  const completed = distribution.bins.some((b) => b.count > 0);
  const trended = points.length >= MIN_TREND_POINTS;
  const distributionCard = (
    <ChartCard
      title="Lead time distribution"
      window={chartLabel}
      help={[DIST_HELP]}
      description={firstSentence(DIST_HELP)}
      level={4}
    >
      {completed ? (
        <Distribution
          label={label}
          rows={leadTimeRows(distribution)}
          marks={percentileMarks(distribution, formatSeconds)}
          seriesLabel="Completed items"
          yTitle="Items"
          xTitle="Lead time (days)"
          describe={leadTimeTooltip}
        />
      ) : (
        <ChartEmpty>No items completed in this window.</ChartEmpty>
      )}
      {trended ? null : (
        <p className="text-xs text-muted-foreground">
          Not enough daily snapshots in this period to draw a trend.
        </p>
      )}
    </ChartCard>
  );
  return (
    <ChartGroup title="Lead time" level={3}>
      {trended ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {distributionCard}
          <ChartCard
            title="Lead time trend (30-day rolling)"
            help={[TREND_HELP]}
            description={firstSentence(TREND_HELP)}
            level={4}
          >
            <LineSeries
              label="Lead time trend"
              data={points}
              series={[
                { key: "p50", label: "P50", token: 1 },
                { key: "p85", label: "P85", token: 2 },
              ]}
              domain={windowDomain(
                new Date(points[0].t).toISOString(),
                new Date(points[points.length - 1].t).toISOString(),
              )}
              yTitle="Days"
              unit="day"
              legend
              points
            />
            <p className="text-xs text-muted-foreground">
              {`${points.length} saved snapshots; each point covers the ${STATS_WINDOW_DAYS} days before it. Type and state filters don't apply.`}
            </p>
          </ChartCard>
        </div>
      ) : (
        distributionCard
      )}
    </ChartGroup>
  );
}
