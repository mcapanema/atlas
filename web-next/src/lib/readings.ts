import type { Forecast } from "../api/forecasts";
import type { FlowMetrics, StateTimes } from "../api/metrics";
import type { ForecastAccuracy } from "../api/snapshots";

export const STALE_AFTER_HOURS = 24;
export const MIN_EVALUATED_FORECASTS = 5;
export const STALE_THROUGHPUT_DAYS = 21;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type Freshness = { label: string; stale: boolean };

/** "Synced 14:02" on the same day, "Synced 3 days ago" otherwise; null with no data. */
export function freshness(dataAsOf: string | null, now: Date): Freshness | null {
  if (dataAsOf === null) return null;
  const at = new Date(dataAsOf);
  const age = now.getTime() - at.getTime();
  const stale = age > STALE_AFTER_HOURS * HOUR_MS;
  if (at.toDateString() === now.toDateString()) {
    const hh = String(at.getHours()).padStart(2, "0");
    const mm = String(at.getMinutes()).padStart(2, "0");
    return { label: `Synced ${hh}:${mm}`, stale };
  }
  const days = Math.max(1, Math.floor(age / DAY_MS));
  return { label: `Synced ${days} ${days === 1 ? "day" : "days"} ago`, stale };
}

export type FlowEfficiencyReading =
  { kind: "measured"; value: number } | { kind: "not-measured"; reason: "no-wait-states" };

// ponytail: a null flow_efficiency with wait states present (nothing measured
// yet) also reads "not-measured"; split the reason if the UI must tell them apart.
export function flowEfficiencyReading(
  metrics: FlowMetrics,
  stateTimes: StateTimes,
): FlowEfficiencyReading {
  const hasWait = stateTimes.states.some((s) => s.wait_state);
  if (!hasWait || metrics.flow_efficiency === null) {
    return { kind: "not-measured", reason: "no-wait-states" };
  }
  return { kind: "measured", value: metrics.flow_efficiency };
}

export type ForecastConfidence =
  | { level: "ok" }
  | { level: "low"; reasons: ("few-evaluated" | "stale-throughput" | "no-completions")[] };

export function forecastConfidence(
  f: Forecast,
  accuracy: ForecastAccuracy | undefined,
  now: Date,
): ForecastConfidence {
  const reasons: ("few-evaluated" | "stale-throughput" | "no-completions")[] = [];
  if (accuracy !== undefined && accuracy.evaluated < MIN_EVALUATED_FORECASTS) {
    reasons.push("few-evaluated");
  }
  // Forecast.last_completed_at is the scope's latest completion at or before
  // the forecast origin (app/application/forecasting/service.py): the honest
  // signal for both "never completed anything" and "throughput went quiet".
  if (f.last_completed_at === null) {
    reasons.push("no-completions");
  } else if (
    now.getTime() - new Date(f.last_completed_at).getTime() >
    STALE_THROUGHPUT_DAYS * DAY_MS
  ) {
    reasons.push("stale-throughput");
  }
  return reasons.length > 0 ? { level: "low", reasons } : { level: "ok" };
}
