import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type {
  DurationStats,
  FlowHistory,
  FlowMetrics,
  MetricsFilters,
  StateTimes,
} from "@/api/metrics";
import type { MetricSnapshot } from "@/api/snapshots";
import { Sparkline } from "@/components/charts/Sparkline";
import { isPartialBucket, MIN_TREND_POINTS } from "@/lib/chartData";
import { formatDay, formatRange } from "@/lib/dates";
import { compareToPrevious } from "@/lib/deltas";
import type { Better, Delta } from "@/lib/deltas";
import { formatSeconds } from "@/lib/duration";
import { spreadMeaning, throughputSentence } from "@/lib/meaning";
import { isRanged, periodDays } from "@/lib/metricsFilters";
import { flowEfficiencyReading } from "@/lib/readings";
import { HEADING, SectionHeading } from "./ChartCard";
import { InfoButton, type Help } from "./InfoButton";
import { PercentilePair } from "./PercentilePair";
import { StatTile } from "./StatTile";

type DurationKey = "lead_time" | "cycle_time" | "queue_time" | "touch_time";

/** The change vs the previous period; undefined draws no row. */
type Compare = (
  pick: (m: FlowMetrics) => number | null,
  better: Better,
  unit?: "percent" | "points",
  of?: "period" | "instant",
) => Delta | undefined;

const p50 = (stats: DurationStats | null) => stats?.p50_seconds ?? null;
const p85 = (stats: DurationStats | null) => stats?.p85_seconds ?? null;
const dur = (seconds: number | null) => (seconds === null ? "—" : formatSeconds(seconds));

/** P50 and P85 side by side, each against the previous period, with the gap between them. */
function durationTile(
  key: DurationKey,
  label: string,
  meta: { metrics: FlowMetrics; compare: Compare },
  copy: {
    dates?: boolean;
    trend?: ReactNode;
    /** Appended to the meaning line. */
    note?: string;
    /** No figure: the link to set waiting states stands in for the pair. */
    notMeasured?: boolean;
  },
) {
  const stats = meta.metrics[key];
  const meaning = spreadMeaning(p50(stats), p85(stats), copy.dates);
  if (copy.notMeasured) {
    return (
      <StatTile
        label={label}
        value={<NotMeasuredLink />}
        meaning="Time in progress, not blocked and not waiting."
      />
    );
  }
  return (
    <StatTile
      label={label}
      figures={
        <PercentilePair
          swatch={Boolean(copy.trend)}
          pair={[
            {
              name: "P50",
              value: dur(p50(stats)),
              delta: meta.compare((m) => p50(m[key]), "lower"),
            },
            {
              name: "P85",
              value: dur(p85(stats)),
              delta: meta.compare((m) => p85(m[key]), "lower"),
            },
          ]}
        />
      }
      meaning={[meaning, stats ? copy.note : null, copy.trend ? TREND_BASIS : null]
        .filter(Boolean)
        .join(" ")}
      trend={copy.trend}
    />
  );
}

// One popover per question, each figure defined by name (F12): an icon per tile was 8 icons.
const SPEED_HELP: Help[] = [
  [
    "Lead time",
    "P50 is the median time from an item arriving to being completed; it arrives when created, or when it leaves Triage if the team's metric rules say so. P85: 85% of items took this long or less, the number to quote when committing to a date.",
  ],
  [
    "Cycle time",
    "P50 is the median time from work starting on an item to it being completed, without the wait before it was picked up. P85: 85% of items took this long or less.",
  ],
];

function movingHelp(phrase: string, ranged: boolean): Help[] {
  return [
    [
      "Throughput",
      `Work items completed ${phrase}, counted when an item reached a done state. Items created already done (logged after the fact) are left out, unless the team's metric rules include them.`,
    ],
    [
      "WIP",
      ranged
        ? "Work items in progress at the end of the selected range: started, and not yet completed, moved back, or canceled by then. Not an average over the range."
        : "Work items in progress right now: started, and not yet completed, moved back, or canceled. Not an average over the window.",
    ],
  ];
}

function waitHelp(phrase: string): Help[] {
  return [
    [
      "Queue time",
      "P50 is the median time an item spent waiting: from arriving until work started, plus any time blocked or in a waiting state (Metric rules) while in progress. P85: 85% waited this long or less.",
    ],
    [
      "Touch time",
      "P50 is the median time an item was in progress, not blocked and not in a waiting state. P85: 85% took this long or less.",
    ],
    [
      "Flow efficiency",
      "For each completed item, the share of its in-progress time not blocked and not waiting, averaged. Waiting states such as In Review are set per team in Metric rules; with none, it reads close to 100%.",
    ],
    [
      "Blocked time",
      `Time the items completed ${phrase} spent blocked while in progress, summed across items.`,
    ],
  ];
}

/** The sparklines' window differs from the card's figures; this says so beside them. */
const TREND_BASIS = "Lines: each day's 30-day P50 and P85.";

type SnapshotPair = "lead_time" | "cycle_time";

/** Each snapshot's own window. */
const SNAPSHOT_DAYS = 30;

/**
 * P50 and P85 over the period from saved snapshots, each covering the 30 days before it. Hidden
 * when type or state filters are on: snapshots are taken without them.
 */
function percentileTrend(
  snapshots: MetricSnapshot[] | undefined,
  key: SnapshotPair,
  metrics: FlowMetrics,
  view: MetricsFilters,
) {
  if (!snapshots || view.types?.length || view.excludeStates?.length) return undefined;
  // A 30-day line can't show a shorter period's change: beside "↑ 52%" it read as flat.
  if (periodDays(view) < SNAPSHOT_DAYS) return undefined;
  const from = metrics.window_start.slice(0, 10);
  const to = metrics.window_end.slice(0, 10);
  const points = snapshots.flatMap((s) => {
    const a = s[`${key}_p50_seconds`];
    const b = s[`${key}_p85_seconds`];
    if (s.captured_on < from || s.captured_on > to || a === null || b === null) return [];
    return [{ t: Date.parse(s.captured_on), value: a, value2: b, s }];
  });
  if (points.length < MIN_TREND_POINTS) return undefined; // as the lead time trend chart
  const name = key === "lead_time" ? "Lead time" : "Cycle time";
  return (
    <Sparkline
      label={`${name} P50 and P85 across the period, each over the 30 days before it`}
      points={points}
      describe={(p) =>
        `P50 ${formatSeconds(p.value)}, P85 ${formatSeconds(p.value2)} over the ${p.s.window_days} days to ${formatDay(p.s.captured_on)}`
      }
    />
  );
}

function NotMeasuredLink() {
  return (
    <Link
      to="/metric-rules"
      className="link inline-flex items-center font-sans text-sm font-normal max-sm:min-h-11"
    >
      Not measured — set waiting states
    </Link>
  );
}

function FlowEfficiency({
  metrics,
  stateTimes,
  compare,
}: {
  metrics: FlowMetrics;
  stateTimes: StateTimes;
  compare: Compare;
}) {
  const reading = flowEfficiencyReading(metrics, stateTimes);
  const measured = reading.kind === "measured";
  return (
    <StatTile
      label="Flow efficiency"
      meaning="Share of in-progress time spent neither blocked nor waiting."
      delta={measured ? compare((m) => m.flow_efficiency, "higher", "points") : undefined}
      value={measured ? `${Math.round(reading.value * 100)}%` : <NotMeasuredLink />}
    />
  );
}

function Question({
  title,
  help,
  className,
  grid,
  children,
}: {
  title: string;
  /** Each figure in the question, defined by name. */
  help: readonly Help[];
  className: string;
  grid: string;
  children: ReactNode;
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <div className="flex items-center gap-1">
        <h3 className={HEADING[3]}>{title}</h3>
        <InfoButton label={title} help={help} />
      </div>
      <div className={`grid gap-4 ${grid}`}>{children}</div>
    </section>
  );
}

function throughputTrend(history: FlowHistory | undefined) {
  if (!history) return undefined;
  const bucket = history.bucket_days === 1 ? "day" : "week";
  return (
    <Sparkline
      label={`Items finished per ${bucket} across the period`}
      points={history.buckets
        // A short oldest bucket would draw as a dip that isn't one.
        .filter((b) => !isPartialBucket(b.start, b.end, history.bucket_days))
        .map((b) => ({ t: Date.parse(b.end), value: b.completed, b }))}
      describe={(p) => throughputSentence(p.b, history.bucket_days)}
    />
  );
}

function wipTrend(history: FlowHistory | undefined) {
  if (!history) return undefined;
  return (
    <Sparkline
      label="Work in progress each day across the period"
      points={history.days.map((d) => ({ t: Date.parse(d.day), value: d.in_progress }))}
      describe={(p) => `${p.value} in progress on ${formatDay(new Date(p.t).toISOString())}`}
    />
  );
}

/** "Last 30 days, compared with the 30 days before", or the range's dates. */
function subLine(view: MetricsFilters, days: number): string {
  const period = view.start && view.end ? formatRange(view.start, view.end) : `Last ${days} days`;
  return `${period}, compared with the ${days === 1 ? "day" : `${days} days`} before`;
}

/** The period's flow figures as stat cards in three questions, each against the period before. */
export function FlowFigures({
  metrics,
  stateTimes,
  previous,
  history,
  snapshots,
  view,
  phrase,
}: {
  metrics: FlowMetrics;
  stateTimes: StateTimes;
  /** The same-length period before; undefined while loading or failed (no delta rows then). */
  previous?: FlowMetrics;
  /** Daily WIP and throughput buckets for the sparklines; undefined hides them. */
  history?: FlowHistory;
  /** Saved daily snapshots for the lead and cycle time sparklines; undefined hides them. */
  snapshots?: MetricSnapshot[];
  view: MetricsFilters;
  /** The period in a sentence: "in the last 30 days" or "between 5 Nov and 5 Dec 2026". */
  phrase: string;
}) {
  const days = periodDays(view);
  const ranged = isRanged(view);
  // No row while the previous period is missing, nor when this period has no figure to compare;
  // a previous period with no completions (a new team) has nothing to compare against.
  const compare: Compare = (pick, better, unit, of) => {
    if (!previous || pick(metrics) === null) return undefined;
    if (previous.completed === 0) return { kind: "none" };
    return compareToPrevious(pick(metrics), pick(previous), better, days, unit, of);
  };
  const meta = { metrics, compare };
  const noWaits = flowEfficiencyReading(metrics, stateTimes).kind === "not-measured";
  return (
    <section aria-label="Flow" className="flex flex-col gap-4">
      <div>
        <SectionHeading>Flow</SectionHeading>
        <p className="text-sm text-muted-foreground">{subLine(view, days)}</p>
      </div>
      <div className="grid gap-4 xl:grid-cols-4">
        <Question
          title="How fast does work finish?"
          help={SPEED_HELP}
          className="xl:col-span-2"
          grid="sm:grid-cols-2"
        >
          {durationTile("lead_time", "Lead time", meta, {
            dates: true,
            // The 30-day trend chart below reads differently on a short period: name this window.
            note: `Items finished ${phrase}.`,
            trend: percentileTrend(snapshots, "lead_time", metrics, view),
          })}
          {durationTile("cycle_time", "Cycle time", meta, {
            dates: true,
            note: `Items finished ${phrase}.`,
            trend: percentileTrend(snapshots, "cycle_time", metrics, view),
          })}
        </Question>
        <Question
          title="How much is moving?"
          help={movingHelp(phrase, ranged)}
          className="xl:col-span-2"
          grid="sm:grid-cols-2"
        >
          <StatTile
            label="Throughput"
            meaning="Items finished in this period."
            value={metrics.completed}
            delta={compare((m) => m.completed, "higher")}
            trend={throughputTrend(history)}
          />
          <StatTile
            label="WIP"
            meaning={
              ranged
                ? "Items started and not yet finished, at the end of the range."
                : "Items started and not yet finished, right now."
            }
            value={metrics.wip}
            delta={compare((m) => m.wip, "neither", "percent", "instant")}
            trend={wipTrend(history)}
          />
        </Question>
        <Question
          title="Where does work wait?"
          help={waitHelp(phrase)}
          className="xl:col-span-4"
          grid="sm:grid-cols-2 lg:grid-cols-4"
        >
          {durationTile("queue_time", "Queue time", meta, {
            note: noWaits
              ? "Without waiting states, only the wait before work started."
              : undefined,
          })}
          {durationTile("touch_time", "Touch time", meta, {
            notMeasured: noWaits,
          })}
          <FlowEfficiency metrics={metrics} stateTimes={stateTimes} compare={compare} />
          <StatTile
            label="Blocked time"
            meaning="Time finished work was flagged blocked. A Blocked workflow state counts in Time in state instead."
            value={formatSeconds(metrics.blocked_seconds)}
            delta={compare((m) => m.blocked_seconds, "lower")}
          />
        </Question>
      </div>
    </section>
  );
}
