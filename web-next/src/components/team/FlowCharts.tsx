import type { FlowHistory } from "@/api/metrics";
import { AreaStack } from "@/components/charts/AreaStack";
import { BarSeries } from "@/components/charts/BarSeries";
import { LineSeries } from "@/components/charts/LineSeries";
import { cfdRows, throughputRows, throughputTitle, windowDomain, wipRows } from "@/lib/chartData";
import { ChartCard, ChartEmpty } from "./ChartCard";

const CFD_SERIES = [
  { key: "done", label: "Done", token: 1 },
  { key: "inProgress", label: "In progress", token: 2 },
  { key: "todo", label: "To do", token: 3 },
] as const;

const DAILY_HELP =
  "Work items completed on each day of the window. Windows of 21 days or fewer bucket per day.";
const WEEKLY_HELP =
  "Work items completed in each trailing 7-day bucket, oldest first. Longer windows bucket per week to keep the shape readable; the oldest bucket is shorter when the window isn't a whole number of weeks.";

/**
 * Cumulative flow, throughput and WIP over time. Throughput and WIP draw on
 * one x-domain (the window), so a date sits at the same x in both (F12).
 */
export function FlowCharts({ history, chartLabel }: { history: FlowHistory; chartLabel: string }) {
  const domain = windowDomain(history.window_start, history.window_end);
  const empty = history.days.length === 0;
  return (
    <>
      <ChartCard
        title={`Cumulative flow (${chartLabel})`}
        help={[
          "How many items sat in each state on each day of the window; Done starts at 0 on the first day. Widening bands mean work arriving faster than it leaves.",
        ]}
      >
        {empty ? (
          <ChartEmpty>No daily history in this window.</ChartEmpty>
        ) : (
          <AreaStack
            label={`Cumulative flow (${chartLabel})`}
            data={cfdRows(history.days)}
            series={[...CFD_SERIES]}
            domain={domain}
          />
        )}
      </ChartCard>
      {/* ponytail: one bucket restates the Throughput figure as a single bar, so it draws nothing. */}
      {history.buckets.length > 1 ? (
        <ChartCard
          title={throughputTitle(history.bucket_days, chartLabel)}
          help={[history.bucket_days === 1 ? DAILY_HELP : WEEKLY_HELP]}
        >
          <BarSeries
            label={throughputTitle(history.bucket_days, chartLabel)}
            data={throughputRows(history.buckets)}
            bar={{ key: "completed", label: "Completed", token: 1 }}
            domain={domain}
          />
        </ChartCard>
      ) : null}
      <ChartCard
        title={`WIP over time (${chartLabel})`}
        help={[
          "Items in progress at the end of each day. A rising line means work is being started faster than it is finished.",
        ]}
      >
        {empty ? (
          <ChartEmpty>No daily history in this window.</ChartEmpty>
        ) : (
          <LineSeries
            label={`WIP over time (${chartLabel})`}
            data={wipRows(history.days)}
            series={[{ key: "wip", label: "Items in progress", token: 1 }]}
            domain={domain}
          />
        )}
      </ChartCard>
    </>
  );
}
