import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type { DurationStats, FlowMetrics, StateTimes } from "@/api/metrics";
import { Card, CardContent } from "@/components/ui/card";
import { formatSeconds } from "@/lib/duration";
import { percentileMeaning } from "@/lib/meaning";
import { flowEfficiencyReading } from "@/lib/readings";
import { HelpLabel } from "./HelpLabel";

const dur = (stats: DurationStats | null, key: keyof DurationStats) =>
  stats ? formatSeconds(stats[key]) : "—";

function Figure({
  label,
  help,
  meaning,
  children,
}: {
  label: string;
  help: string[];
  meaning: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">
        <HelpLabel label={label} help={help} />
      </dt>
      <dd className="flex flex-col">
        <span className="font-mono text-xl font-medium tabular-nums">{children}</span>
        <span className="max-w-xs text-xs text-pretty text-muted-foreground">{meaning}</span>
      </dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 basis-56 flex-col gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <dl className="flex flex-wrap gap-x-8 gap-y-4">{children}</dl>
    </div>
  );
}

const percentiles = (stats: DurationStats | null, from: "created" | "started") =>
  percentileMeaning(stats?.p50_seconds ?? null, stats?.p85_seconds ?? null, from);

function FlowEfficiency({ metrics, stateTimes }: { metrics: FlowMetrics; stateTimes: StateTimes }) {
  const reading = flowEfficiencyReading(metrics, stateTimes);
  return (
    <Figure
      label="Flow efficiency"
      meaning="Share of in-progress time spent neither blocked nor waiting."
      help={[
        "For each completed item, the share of its in-progress time that was not blocked and not in a waiting state, averaged across items. Waiting before work started isn't counted here (see Queue time). Waiting states such as In Review are listed per team in Metric rules; a team that lists none and rarely marks work blocked reads close to 100%.",
      ]}
    >
      {reading.kind === "measured" ? (
        `${Math.round(reading.value * 100)}%`
      ) : (
        <Link
          to="/metric-rules"
          className="font-sans text-sm font-normal underline underline-offset-4"
        >
          Not measured — set waiting states
        </Link>
      )}
    </Figure>
  );
}

/** The window's flow figures in three questions: how fast, where it waits, how much. */
export function FlowFigures({
  metrics,
  stateTimes,
  windowText,
  phrase,
  ranged,
}: {
  metrics: FlowMetrics;
  stateTimes: StateTimes;
  windowText: string;
  /** The period in a sentence: "in the last 30 days" or "between 5 Nov and 5 Dec 2026". */
  phrase: string;
  ranged: boolean;
}) {
  return (
    <section aria-label="Flow figures">
      <Card>
        <CardContent className="flex flex-wrap gap-x-10 gap-y-6">
          <Group title="How fast does work finish?">
            <Figure
              label="Lead time P50"
              meaning={percentiles(metrics.lead_time, "created")}
              help={[
                "Median time from an item arriving to being completed. It arrives when created, or when it leaves Triage if the team's metric rules say so. Half of completed items took less than this.",
                "85% of items went from arriving to completed in this time or less. The number to quote when committing to a date.",
              ]}
            >
              {dur(metrics.lead_time, "p50_seconds")}
            </Figure>
            <Figure
              label="Cycle time P50"
              meaning={percentiles(metrics.cycle_time, "started")}
              help={[
                "Median time from work starting on an item to it being completed. Excludes the wait before it was picked up.",
                "85% of items went from started to completed in this time or less.",
              ]}
            >
              {dur(metrics.cycle_time, "p50_seconds")}
            </Figure>
          </Group>
          <Group title="Where does work wait?">
            <Figure
              label="Queue time P50"
              meaning="Typical waiting time: before work starts, plus time blocked or in a wait state."
              help={[
                "Median time an item spent waiting: from arriving until work started, plus any time it was blocked or in a waiting state (Metric rules) while in progress.",
              ]}
            >
              {dur(metrics.queue_time, "p50_seconds")}
            </Figure>
            <Figure
              label="Touch time P50"
              meaning="Typical time from start to done, not counting waiting or blocked time."
              help={[
                "Median time an item was in progress, not blocked and not in a waiting state.",
              ]}
            >
              {dur(metrics.touch_time, "p50_seconds")}
            </Figure>
            <FlowEfficiency metrics={metrics} stateTimes={stateTimes} />
            <Figure
              label={`Blocked time (${windowText})`}
              meaning="Total time finished work spent blocked."
              help={[
                `Time the items completed ${phrase} spent blocked while in progress (start to done), summed across items.`,
              ]}
            >
              {formatSeconds(metrics.blocked_seconds)}
            </Figure>
          </Group>
          <Group title="How much is moving?">
            <Figure
              label={`Throughput (${windowText})`}
              meaning="Items finished in this period."
              help={[
                `Work items completed ${phrase}. Counted at the moment an item reached a done state. Items created already done (logged after the fact) are left out of every metric, unless the team's metric rules include them.`,
              ]}
            >
              {metrics.completed}
            </Figure>
            <Figure
              label={ranged ? "WIP (at range end)" : "WIP (now)"}
              meaning={
                ranged
                  ? "Items started and not yet finished, at the end of the range."
                  : "Items started and not yet finished, right now."
              }
              help={[
                ranged
                  ? "Work items in progress at the end of the selected range: started, and not yet completed, moved back, or canceled by then. Not an average over the range."
                  : "Work items in progress right now: started, and not yet completed, moved back, or canceled. Not an average over the window.",
              ]}
            >
              {metrics.wip}
            </Figure>
          </Group>
        </CardContent>
      </Card>
    </section>
  );
}
