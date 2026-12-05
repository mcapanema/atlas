import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type { DurationStats, FlowMetrics, StateTimes } from "@/api/metrics";
import { Card, CardContent } from "@/components/ui/card";
import { formatSeconds } from "@/lib/duration";
import { flowEfficiencyReading } from "@/lib/readings";
import { HelpLabel } from "./HelpLabel";

const dur = (stats: DurationStats | null, key: keyof DurationStats) =>
  stats ? formatSeconds(stats[key]) : "—";

function Figure({
  label,
  help,
  sub,
  children,
}: {
  label: string;
  help: string[];
  sub?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">
        <HelpLabel label={label} help={help} />
      </dt>
      <dd className="flex flex-col">
        <span className="font-mono text-xl font-medium tabular-nums">{children}</span>
        {sub ? <span className="font-mono text-xs text-muted-foreground">{sub}</span> : null}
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

function Pair({ stats }: { stats: DurationStats | null }) {
  return `${dur(stats, "p50_seconds")} · ${dur(stats, "p85_seconds")}`;
}

function FlowEfficiency({ metrics, stateTimes }: { metrics: FlowMetrics; stateTimes: StateTimes }) {
  const reading = flowEfficiencyReading(metrics, stateTimes);
  return (
    <Figure
      label="Flow efficiency"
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

/** The window's flow figures in three groups: Speed, Flow, Volume. */
export function FlowFigures({
  metrics,
  stateTimes,
  windowText,
  ranged,
}: {
  metrics: FlowMetrics;
  stateTimes: StateTimes;
  windowText: string;
  ranged: boolean;
}) {
  return (
    <section aria-label="Flow figures">
      <Card>
        <CardContent className="flex flex-wrap gap-x-10 gap-y-6">
          <Group title="Speed">
            <Figure
              label="Lead time"
              sub="P50 · P85"
              help={[
                "Median time from an item arriving to being completed. It arrives when created, or when it leaves Triage if the team's metric rules say so. Half of completed items took less than this.",
                "85% of items went from arriving to completed in this time or less. The number to quote when committing to a date.",
              ]}
            >
              <Pair stats={metrics.lead_time} />
            </Figure>
            <Figure
              label="Cycle time"
              sub="P50 · P85"
              help={[
                "Median time from work starting on an item to it being completed. Excludes the wait before it was picked up.",
                "85% of items went from started to completed in this time or less.",
              ]}
            >
              <Pair stats={metrics.cycle_time} />
            </Figure>
          </Group>
          <Group title="Flow">
            <Figure
              label="Queue time P50"
              help={[
                "Median time an item spent waiting: from arriving until work started, plus any time it was blocked or in a waiting state (Metric rules) while in progress.",
              ]}
            >
              {dur(metrics.queue_time, "p50_seconds")}
            </Figure>
            <Figure
              label="Touch time P50"
              help={[
                "Median time an item was in progress, not blocked and not in a waiting state.",
              ]}
            >
              {dur(metrics.touch_time, "p50_seconds")}
            </Figure>
            <FlowEfficiency metrics={metrics} stateTimes={stateTimes} />
            <Figure
              label={`Blocked time (${windowText})`}
              help={[
                `Time the items completed in the last ${windowText} spent blocked while in progress (start to done), summed across items.`,
              ]}
            >
              {formatSeconds(metrics.blocked_seconds)}
            </Figure>
          </Group>
          <Group title="Volume">
            <Figure
              label={`Throughput (${windowText})`}
              help={[
                `Work items completed in the last ${windowText}. Counted at the moment an item reached a done state. Items created already done (logged after the fact) are left out of every metric, unless the team's metric rules include them.`,
              ]}
            >
              {metrics.completed}
            </Figure>
            <Figure
              label={ranged ? "WIP (at range end)" : "WIP (now)"}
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
