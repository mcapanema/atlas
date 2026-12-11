import { useState } from "react";

import type { FlowHistory } from "@/api/metrics";
import { AreaStack } from "@/components/charts/AreaStack";
import { BarSeries } from "@/components/charts/BarSeries";
import { LineSeries } from "@/components/charts/LineSeries";
import { swatchOf, type Series } from "@/components/charts/parts";
import { Button } from "@/components/ui/button";
import { cfdRows, periodDomain, throughputRows, throughputTitle, wipRows } from "@/lib/chartData";
import { firstSentence } from "@/lib/firstSentence";
import { ChartCard, ChartEmpty, ChartGroup } from "./ChartCard";

// Stacked bottom to top, each phase its own hue: sage Done, cobalt In progress
// (the accent, the work that matters now), sand To do, filled lightly: it is
// usually the biggest band and the least news.
const PHASES = [
  { key: "done", label: "Done", token: 6 },
  { key: "inProgress", label: "In progress", token: 1 },
  { key: "todo", label: "To do", token: 7, quiet: true },
] as const satisfies readonly Series[];

const DAILY_HELP =
  "Work items completed on each day of the window. Windows of 21 days or fewer bucket per day.";
const CFD_HELP =
  "How many items sat in each state on each day of the period; Done counts from the day before it, so the first day shows that day's completions. Widening bands mean work arriving faster than it leaves. Turn a state off to read the others at a larger scale.";
const WIP_HELP =
  "Items in progress at the end of each day. A rising line means work is being started faster than it is finished.";
const WEEKLY_HELP =
  "Work items completed in each trailing 7-day bucket, oldest first. Longer windows bucket per week to keep the shape readable; the oldest bucket is shorter when the window isn't a whole number of weeks.";

/**
 * The CFD, with a toggle per phase. All start on; To do can dwarf the others (F11),
 * so turning it off rescales the rest. The last phase on cannot be turned off.
 */
function CumulativeFlow({ history, chartLabel }: { history: FlowHistory; chartLabel: string }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = PHASES.filter((p) => !hidden.has(p.key));
  const toggle = (key: string) => {
    const next = new Set(hidden);
    if (!next.delete(key)) next.add(key);
    setHidden(next);
  };
  const label = `Cumulative flow (${chartLabel})`;
  return (
    <ChartCard
      title="Cumulative flow"
      window={chartLabel}
      help={[CFD_HELP]}
      description={firstSentence(CFD_HELP)}
      level={4}
    >
      {history.days.length === 0 ? (
        <ChartEmpty>No daily history in this window.</ChartEmpty>
      ) : (
        <>
          <div className="flex flex-wrap justify-end gap-2" role="group" aria-label="States shown">
            {[...PHASES].reverse().map((p) => {
              const on = !hidden.has(p.key);
              return (
                <Button
                  key={p.key}
                  variant={on ? "outline" : "ghost"}
                  size="xs"
                  aria-pressed={on}
                  disabled={on && shown.length === 1}
                  onClick={() => toggle(p.key)}
                >
                  <span
                    aria-hidden
                    className={`size-2.5 rounded-xs transition-colors ${on ? swatchOf(p) : "ring-1 ring-muted-foreground ring-inset"}`}
                  />
                  {p.label}
                </Button>
              );
            })}
          </div>
          <AreaStack
            label={label}
            data={cfdRows(history.days)}
            series={shown}
            domain={periodDomain(history.window_start, history.window_end)}
            yTitle="Items"
            legend={false}
          />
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
  const domain = periodDomain(history.window_start, history.window_end);
  const empty = history.days.length === 0;
  const throughputHelp = history.bucket_days === 1 ? DAILY_HELP : WEEKLY_HELP;
  return (
    <ChartGroup title="Flow over time" level={3}>
      <CumulativeFlow history={history} chartLabel={chartLabel} />
      <div className="grid gap-6 lg:grid-cols-2">
        {/* ponytail: one bucket restates the Throughput figure as a single bar, so it draws nothing. */}
        {history.buckets.length > 1 ? (
          <ChartCard
            title={throughputTitle(history.bucket_days)}
            window={chartLabel}
            help={[throughputHelp]}
            description={firstSentence(throughputHelp)}
            level={4}
          >
            <BarSeries
              label={`${throughputTitle(history.bucket_days)} (${chartLabel})`}
              data={throughputRows(history.buckets, history.bucket_days)}
              bar={{ key: "completed", label: "Completed", token: 1 }}
              domain={domain}
              yTitle="Items"
            />
          </ChartCard>
        ) : null}
        <ChartCard
          title="WIP over time"
          window={chartLabel}
          className={history.buckets.length > 1 ? undefined : "lg:col-span-2"}
          help={[WIP_HELP]}
          description={firstSentence(WIP_HELP)}
          level={4}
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
              curve="linear"
            />
          )}
        </ChartCard>
      </div>
    </ChartGroup>
  );
}
