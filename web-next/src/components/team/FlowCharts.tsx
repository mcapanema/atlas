import { useState } from "react";

import type { FlowHistory } from "@/api/metrics";
import { AreaStack } from "@/components/charts/AreaStack";
import { BarSeries } from "@/components/charts/BarSeries";
import { LineSeries } from "@/components/charts/LineSeries";
import { Button } from "@/components/ui/button";
import { cfdRows, throughputRows, throughputTitle, windowDomain, wipRows } from "@/lib/chartData";
import { firstSentence } from "@/lib/firstSentence";
import { ChartCard, ChartEmpty, ChartGroup } from "./ChartCard";

// Stacked bottom to top. In progress is the accent (the work that matters now),
// on a slate Done and under a teal To do, so no band reads as its neighbour.
const DONE = { key: "done", label: "Done", token: 4 } as const;
const IN_PROGRESS = { key: "inProgress", label: "In progress", token: 1 } as const;
const TODO = { key: "todo", label: "To do", token: 2 } as const;

const DAILY_HELP =
  "Work items completed on each day of the window. Windows of 21 days or fewer bucket per day.";
const CFD_HELP =
  "How many items sat in each state on each day of the window; Done starts at 0 on the first day. Widening bands mean work arriving faster than it leaves. To do is hidden by default because a long backlog flattens the other bands.";
const WIP_HELP =
  "Items in progress at the end of each day. A rising line means work is being started faster than it is finished.";
const WEEKLY_HELP =
  "Work items completed in each trailing 7-day bucket, oldest first. Longer windows bucket per week to keep the shape readable; the oldest bucket is shorter when the window isn't a whole number of weeks.";

/**
 * The CFD. To do usually dwarfs everything else and would flatten In progress
 * into a sliver (F11), so it is off until asked for.
 */
function CumulativeFlow({ history, chartLabel }: { history: FlowHistory; chartLabel: string }) {
  const [withTodo, setWithTodo] = useState(false);
  const title = `Cumulative flow (${chartLabel})`;
  return (
    <ChartCard title={title} help={[CFD_HELP]} description={firstSentence(CFD_HELP)} level={3}>
      {history.days.length === 0 ? (
        <ChartEmpty>No daily history in this window.</ChartEmpty>
      ) : (
        <>
          <AreaStack
            label={title}
            data={cfdRows(history.days)}
            series={withTodo ? [DONE, IN_PROGRESS, TODO] : [DONE, IN_PROGRESS]}
            domain={windowDomain(history.window_start, history.window_end)}
            yTitle="Items"
          />
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="xs"
              aria-pressed={withTodo}
              onClick={() => setWithTodo(!withTodo)}
            >
              {withTodo ? "Hide To do" : "Show To do"}
            </Button>
            {withTodo ? null : <span className="text-xs text-muted-foreground">To do hidden</span>}
          </div>
        </>
      )}
    </ChartCard>
  );
}

/**
 * Cumulative flow, throughput and WIP over time, all over the window (F12).
 * The CFD and WIP share one date axis; throughput draws one band per bucket.
 */
export function FlowCharts({ history, chartLabel }: { history: FlowHistory; chartLabel: string }) {
  const domain = windowDomain(history.window_start, history.window_end);
  const empty = history.days.length === 0;
  const throughputHelp = history.bucket_days === 1 ? DAILY_HELP : WEEKLY_HELP;
  return (
    <ChartGroup title="Flow over time">
      <CumulativeFlow history={history} chartLabel={chartLabel} />
      <div className="grid gap-6 lg:grid-cols-2">
        {/* ponytail: one bucket restates the Throughput figure as a single bar, so it draws nothing. */}
        {history.buckets.length > 1 ? (
          <ChartCard
            title={throughputTitle(history.bucket_days, chartLabel)}
            help={[throughputHelp]}
            description={firstSentence(throughputHelp)}
            level={3}
          >
            <BarSeries
              label={throughputTitle(history.bucket_days, chartLabel)}
              data={throughputRows(history.buckets)}
              bar={{ key: "completed", label: "Completed", token: 1 }}
              domain={domain}
              yTitle="Items"
            />
          </ChartCard>
        ) : null}
        <ChartCard
          title={`WIP over time (${chartLabel})`}
          className={history.buckets.length > 1 ? undefined : "lg:col-span-2"}
          help={[WIP_HELP]}
          description={firstSentence(WIP_HELP)}
          level={3}
        >
          {empty ? (
            <ChartEmpty>No daily history in this window.</ChartEmpty>
          ) : (
            <LineSeries
              label={`WIP over time (${chartLabel})`}
              data={wipRows(history.days)}
              series={[{ key: "wip", label: "In progress", token: 1 }]}
              domain={domain}
              yTitle="Items in progress"
            />
          )}
        </ChartCard>
      </div>
    </ChartGroup>
  );
}
