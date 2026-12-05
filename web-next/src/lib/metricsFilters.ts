import type { MetricsFilters } from "../api/metrics";
import { formatRange } from "./dates";
import { STATS_WINDOW_DAYS } from "./windows";

/** URL keys, same as classic: window, start, end, types (comma-joined), xstates (comma-joined). */
const KEYS = ["window", "start", "end", "types", "xstates"] as const;

export function filtersFromSearchParams(params: URLSearchParams): MetricsFilters {
  const filters: MetricsFilters = {};
  const window = params.get("window");
  if (window) filters.windowDays = Number(window);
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
