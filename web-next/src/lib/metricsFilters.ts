import type { MetricsFilters } from "../api/metrics";
import { formatRange } from "./dates";
import { STATS_WINDOW_DAYS } from "./windows";

/** URL keys, same as classic: window, start, end, types (comma-joined), xstates (comma-joined). */
const KEYS = ["window", "start", "end", "types", "xstates"] as const;

/** "30d" for a preset, "5 Nov – 5 Dec 2026" for a custom range. */
export function windowLabel(filters: MetricsFilters): string {
  if (filters.start && filters.end) {
    return formatRange(filters.start, filters.end);
  }
  return `${filters.windowDays ?? STATS_WINDOW_DAYS}d`;
}

/** "in the last 30 days" or "between 5 Nov and 5 Dec 2026": the period in a sentence. */
export function windowPhrase(filters: MetricsFilters): string {
  if (filters.start && filters.end) {
    return `between ${formatRange(filters.start, filters.end).replace(" – ", " and ")}`;
  }
  return `in the last ${filters.windowDays ?? STATS_WINDOW_DAYS} days`;
}

/**
 * The filters with the period named: a custom range as is, otherwise the
 * window (the default when none is chosen). The API's own defaults differ per
 * endpoint (30 or 90 days), so the page always sends this explicitly.
 */
export function effectiveFilters(filters: MetricsFilters): MetricsFilters {
  if (isRanged(filters)) return filters;
  return { ...filters, windowDays: filters.windowDays ?? STATS_WINDOW_DAYS };
}

/** Only the item filters, for sections that don't follow the selected period. */
export function itemFilters(filters: MetricsFilters): MetricsFilters {
  return { types: filters.types, excludeStates: filters.excludeStates };
}

export function isRanged(filters: MetricsFilters): boolean {
  return Boolean(filters.start && filters.end);
}

/** True when any filter differs from the page defaults (the 30-day window, no types, no excluded states). */
export function hasActiveFilters(filters: MetricsFilters): boolean {
  return (
    isRanged(filters) ||
    (filters.windowDays !== undefined && filters.windowDays !== STATS_WINDOW_DAYS) ||
    (filters.types?.length ?? 0) > 0 ||
    (filters.excludeStates?.length ?? 0) > 0
  );
}

export function filtersFromSearchParams(params: URLSearchParams): MetricsFilters {
  const filters: MetricsFilters = {};
  const window = params.get("window");
  const days = Number(window);
  // 7–365: the API's window_days bounds (history, distribution and health reject fewer than 7).
  if (window && /^\d+$/.test(window) && days >= 7 && days <= 365) filters.windowDays = days;
  const start = params.get("start");
  const end = params.get("end");
  if (start && end) {
    filters.start = start;
    filters.end = end;
  }
  const types = params.get("types");
  if (types) filters.types = types.split(",");
  const xstates = params.get("xstates");
  if (xstates) filters.excludeStates = xstates.split(",");
  return filters;
}

export function applyFiltersToSearchParams(params: URLSearchParams, filters: MetricsFilters): void {
  for (const key of KEYS) params.delete(key);
  if (filters.start && filters.end) {
    params.set("start", filters.start);
    params.set("end", filters.end);
  } else if (filters.windowDays !== undefined) {
    params.set("window", String(filters.windowDays));
  }
  if (filters.types?.length) params.set("types", filters.types.join(","));
  if (filters.excludeStates?.length) params.set("xstates", filters.excludeStates.join(","));
}

/**
 * The period a page is showing: a custom range by its own dates, otherwise
 * "Last N days · <start> – <end>" of the window the API resolved (null until
 * that window has loaded).
 */
export function periodText(
  filters: MetricsFilters,
  window: { window_start: string; window_end: string } | undefined,
): string | null {
  if (filters.start && filters.end) return formatRange(filters.start, filters.end);
  if (!window) return null;
  const days = filters.windowDays ?? STATS_WINDOW_DAYS;
  return `Last ${days} days · ${formatRange(window.window_start, window.window_end)}`;
}
