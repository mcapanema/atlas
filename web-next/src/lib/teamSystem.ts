import type { Forecast } from "../api/forecasts";
import type { BugMetrics, FlowHistory, FlowMetrics, StateTimes } from "../api/metrics";

export interface StageReading {
  state: string;
  wip: number;
  medianSeconds: number;
  share: number;
  isWait: boolean;
  isBottleneck: boolean;
}

export interface TeamSystem {
  arrivalsPerWeek: number | null;
  completionsPerWeek: number | null;
  loadWeeks: number | null;
  bugShare: number | null;
  stages: StageReading[];
  bottleneck: string | null;
  forecastP85: string | null;
  /** Items the forecast counts; 0 means nothing is left to forecast. Null without a forecast. */
  forecastRemaining: number | null;
  /** Items in progress now (Flow figures' WIP): the total the stage counts are placed out of. */
  wip: number;
  /** Days of throughput history the forecast replays; null without a forecast. */
  forecastBasisDays: number | null;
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
  const deltas = values.length - 1;
  if (deltas < 1) return null;
  const last = values[deltas] ?? 0;
  const first = values[0] ?? 0;
  return ((last - first) / deltas) * 7;
}

function loadWeeks(wip: number, completionsPerWeek: number | null): number | null {
  if (completionsPerWeek === null || completionsPerWeek <= 0) return null;
  return wip / completionsPerWeek;
}

function bugShare(bugs: BugMetrics | undefined): number | null {
  if (bugs?.state !== "ok") return null;
  const total = bugs.completed + bugs.non_bug_completed;
  return total > 0 ? bugs.completed / total : null;
}

function orderedStages(stateTimes: StateTimes, stateOrder: string[]): StageReading[] {
  const rank = (state: string) => {
    const i = stateOrder.indexOf(state);
    return i === -1 ? stateOrder.length : i;
  };
  // Array.prototype.sort is stable: unlisted states keep stateTimes order.
  return [...stateTimes.states]
    .sort((a, b) => rank(a.state) - rank(b.state))
    .map((s) => ({
      state: s.state,
      wip: s.queue,
      medianSeconds: s.median_seconds,
      share: s.share,
      isWait: s.wait_state,
      isBottleneck: s.state === stateTimes.bottleneck,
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
  return {
    arrivalsPerWeek,
    completionsPerWeek,
    loadWeeks: loadWeeks(i.metrics.wip, completionsPerWeek),
    bugShare: bugShare(i.bugs),
    stages: orderedStages(i.stateTimes, i.stateOrder),
    bottleneck: i.stateTimes.bottleneck,
    forecastP85: i.forecast?.completion?.p85_date ?? null,
    forecastRemaining: i.forecast?.remaining ?? null,
    wip: i.metrics.wip,
    forecastBasisDays: i.forecast ? basisDays(i.forecast) : null,
  };
}
