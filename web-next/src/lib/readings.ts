import type { Forecast } from "../api/forecasts";
import { MONTHS } from "./dates";
import type { FlowMetrics, StateTimes } from "../api/metrics";
import type { ForecastAccuracy } from "../api/snapshots";

export const STALE_AFTER_HOURS = 24;
export const MIN_EVALUATED_FORECASTS = 5;
export const STALE_THROUGHPUT_DAYS = 21;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type Freshness = { label: string; stale: boolean };

const clock = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * "Synced 14:02" today, "Synced yesterday 23:00", "Synced 3 Dec 14:02" beyond
 * (with the year when it isn't this one: "Synced 30 Dec 2025 14:02");
 * null with no data or an unparseable date. A future timestamp (clock skew)
 * reads "Synced just now" and is never stale.
 */
export function freshness(dataAsOf: string | null, now: Date): Freshness | null {
  if (dataAsOf === null) return null;
  const at = new Date(dataAsOf);
  if (Number.isNaN(at.getTime())) return null;
  const age = now.getTime() - at.getTime();
  if (age < 0) return { label: "Synced just now", stale: false };
  const stale = age > STALE_AFTER_HOURS * HOUR_MS;
  if (at.toDateString() === now.toDateString()) return { label: `Synced ${clock(at)}`, stale };
  // Calendar arithmetic, not now minus 24h: a day with a clock change isn't 24 hours long.
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) {
    return { label: `Synced yesterday ${clock(at)}`, stale };
  }
  const year = at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`;
  return { label: `Synced ${at.getDate()} ${MONTHS[at.getMonth()]}${year} ${clock(at)}`, stale };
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

export type ForecastConfidenceReason = "few-evaluated" | "stale-throughput" | "no-completions";

export type ForecastConfidence =
  { level: "ok" } | { level: "low"; reasons: ForecastConfidenceReason[] };

export function forecastConfidence(
  f: Forecast,
  accuracy: ForecastAccuracy | undefined,
  now: Date,
): ForecastConfidence {
  const reasons: ForecastConfidenceReason[] = [];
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
