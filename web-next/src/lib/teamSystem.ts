import type { Forecast } from "../api/forecasts";
import type { BugMetrics, FlowHistory, FlowMetrics, StateTimes } from "../api/metrics";
import { bugSpike } from "./bugs";
import { stateCategory } from "./stateCategory";

export interface StageReading {
  state: string;
  wip: number;
  medianSeconds: number;
  share: number;
  isWait: boolean;
  isBottleneck: boolean;
  /** Completed items the median rests on. */
  items: number;
}

export interface TeamSystem {
  arrivalsPerWeek: number | null;
  /** Net of reopened work, from the CFD: what the backlog balance compares with arrivals. */
  completionsPerWeek: number | null;
  /** Flow's Throughput (each completion once) as a weekly rate: the count the page leads with. */
  finishedPerWeek: number | null;
  bugShare: number | null;
  /** A sentence when the latest full bucket of new bugs is far above the period's usual. */
  bugSpike: string | null;
  stages: StageReading[];
  bottleneck: string | null;
  /** The two states whose shares are within BOTTLENECK_MARGIN, when no one state leads. */
  split: [string, string] | null;
  forecastP85: string | null;
  /** Items the forecast counts; 0 means nothing is left to forecast. Null without a forecast. */
  forecastRemaining: number | null;
  /** Items in progress now (Flow's WIP): the total the stage counts are placed out of. */
  wip: number;
  /** Days of throughput history the forecast replays; null without a forecast. */
  forecastBasisDays: number | null;
  /** Fewest items a stage's median needs before it is more than a hint. */
  minSample: number;
}

interface Input {
  history: FlowHistory;
  metrics: FlowMetrics;
  stateTimes: StateTimes;
  stateOrder: string[];
  bugs?: BugMetrics;
  forecast?: Forecast;
}

/**
 * Per-week rate from a cumulative series: sum of day-over-day deltas divided
 * by the number of deltas, times 7. The API returns one point per calendar day
 * from the window's start date to its end (daily_flow_counts, inclusive), so a
 * 7-day window is 8 points and 7 deltas. Negative days count as is.
 */
function weeklyRate(values: number[]): number | null {
  const [first, ...rest] = values;
  const last = rest.at(-1);
  if (first === undefined || last === undefined) return null;
  return ((last - first) / rest.length) * 7;
}

function bugShare(bugs: BugMetrics | undefined): number | null {
  if (bugs?.state !== "ok") return null;
  const total = bugs.completed + bugs.non_bug_completed;
  return total > 0 ? bugs.completed / total : null;
}

/** The stage with the largest median among those backed by at least `minSample` items; null when none is. */
export function slowestStage({ stages, minSample }: TeamSystem): StageReading | null {
  return stages
    .filter((s) => s.items >= minSample)
    .reduce<StageReading | null>(
      (best, s) => (!best || s.medianSeconds > best.medianSeconds ? s : best),
      null,
    );
}

/** True when a stage below the sample floor has a longer median than `slowest`, so the slowest is not the longest overall. */
export function longerBelowFloor(system: TeamSystem, slowest: StageReading): boolean {
  return system.stages.some(
    (s) => s.items < system.minSample && s.medianSeconds > slowest.medianSeconds,
  );
}

/** A state must lead the next by this much share of in-progress time to be named the bottleneck. */
export const BOTTLENECK_MARGIN = 0.05;

/**
 * The API's named bottleneck, kept only when it leads the runner-up by the margin; closer than
 * that, no state is named and the top two are reported as a split.
 */
export function periodBottleneck(
  stages: Array<Pick<StageReading, "state" | "share">>,
  named: string | null,
): { state: string | null; split: [string, string] | null } {
  if (named === null) return { state: null, split: null };
  const [top, second] = [...stages].sort((a, b) => b.share - a.share);
  if (top && second && top.share - second.share < BOTTLENECK_MARGIN - 1e-9) {
    return { state: null, split: [top.state, second.state] };
  }
  return { state: named, split: null };
}

function orderedStages(
  stateTimes: StateTimes,
  stateOrder: string[],
  bottleneck: string | null,
): StageReading[] {
  const rank = (state: string) => {
    const i = stateOrder.indexOf(state);
    return i === -1 ? stateOrder.length : i;
  };
  // A waiting-to-start state only collects time when started work is moved back: with
  // nothing in it now it is not a stage work moves through (unless it is the bottleneck).
  const passedThrough = (s: StateTimes["states"][number]) =>
    s.queue > 0 || s.state === bottleneck || stateCategory(s.state, stateOrder) !== "todo";
  // Array.prototype.sort is stable: unlisted states keep stateTimes order.
  return [...stateTimes.states]
    .filter(passedThrough)
    .sort((a, b) => rank(a.state) - rank(b.state))
    .map((s) => ({
      state: s.state,
      wip: s.queue,
      medianSeconds: s.median_seconds,
      share: s.share,
      isWait: s.wait_state,
      isBottleneck: s.state === bottleneck,
      items: s.items,
    }));
}

const DAY_MS = 86_400_000;

/** Days of history the forecast replays. */
export function basisDays(forecast: Pick<Forecast, "window_start" | "window_end">): number {
  return Math.round((Date.parse(forecast.window_end) - Date.parse(forecast.window_start)) / DAY_MS);
}

export function deriveTeamSystem(i: Input): TeamSystem {
  const days = i.history.days;
  const arrivalsPerWeek = weeklyRate(days.map((d) => d.in_progress + d.done));
  const completionsPerWeek = weeklyRate(days.map((d) => d.done));
  const { state: bottleneck, split } = periodBottleneck(
    i.stateTimes.states,
    i.stateTimes.bottleneck,
  );
  const periodDays = basisDays(i.metrics);
  return {
    arrivalsPerWeek,
    completionsPerWeek,
    finishedPerWeek: periodDays > 0 ? (i.metrics.completed / periodDays) * 7 : null,
    bugShare: bugShare(i.bugs),
    bugSpike: bugSpike(i.bugs),
    stages: orderedStages(i.stateTimes, i.stateOrder, bottleneck),
    bottleneck,
    split,
    forecastP85: i.forecast?.completion?.p85_date ?? null,
    forecastRemaining: i.forecast?.remaining ?? null,
    wip: i.metrics.wip,
    forecastBasisDays: i.forecast ? basisDays(i.forecast) : null,
    minSample: i.stateTimes.min_sample,
  };
}
