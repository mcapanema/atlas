import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { OutcomeBucket } from "../lib/chartData";
import { apiFetch } from "./client";
import { metricsParams, type MetricsFilters, type MetricsScope } from "./metrics";

export type { OutcomeBucket };

export interface CompletionForecast {
  trials: number;
  p50_date: string;
  p75_date: string;
  p85_date: string;
  p95_date: string;
  outcomes: OutcomeBucket[];
}

export interface Forecast {
  window_start: string;
  window_end: string;
  remaining: number;
  /** Names of the current iterations the forecast counted; empty when it counts any. */
  iterations: string[];
  /** The open state types `remaining` counts: the team's remaining rule. */
  counted_state_types: string[];
  completion: CompletionForecast | null;
  confidence: number | null;
  last_completed_at: string | null;
}

export interface ForecastOptions {
  /** Only the item filters are forwarded — see the comment below. */
  filters?: MetricsFilters;
  /** ISO YYYY-MM-DD; asks the API for the odds of finishing by this date. */
  targetDate?: string;
  /** Scenario override for the backlog size; omitted means "the real count". */
  remaining?: number;
  /** False holds the query back (default true). */
  enabled?: boolean;
}

function forecastSearch(params: string | null, targetDate?: string, remaining?: number) {
  const search = new URLSearchParams(params ?? "");
  if (targetDate) search.set("target_date", targetDate);
  if (remaining !== undefined) search.set("remaining", String(remaining));
  return search;
}

export function useForecast(scope: MetricsScope, options: ForecastOptions = {}) {
  const { filters, targetDate, remaining, enabled = true } = options;
  // The page's period is deliberately NOT forwarded: window_end doubles as the
  // forecast origin, so a custom past range would turn "P85 finish" into a
  // backtest date instead of a prediction. Passing only the item-filter subset
  // to metricsParams makes that structural rather than a rule to remember.
  const params = metricsParams(scope, {
    types: filters?.types,
    excludeStates: filters?.excludeStates,
  });
  const search = forecastSearch(params, targetDate, remaining);
  return useQuery({
    queryKey: [
      "forecasts",
      scope,
      filters?.types,
      filters?.excludeStates,
      targetDate ?? null,
      remaining ?? null,
    ],
    enabled: enabled && params !== null,
    queryFn: () => apiFetch<Forecast>(`/api/forecasts?${search.toString()}`),
    // The `remaining` scenario override changes the query key on every
    // keystroke; without this, `data` goes undefined mid-refetch and
    // ForecastCard swaps the whole card for its loading skeleton, dropping
    // keyboard focus out of the input the user is still typing in.
    placeholderData: keepPreviousData,
  });
}
