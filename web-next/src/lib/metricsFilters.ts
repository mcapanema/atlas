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

/** A custom range's last day (ISO), or null on a preset. */
export function rangeEnd(filters: MetricsFilters): string | null {
  return isRanged(filters) ? (filters.end ?? null) : null;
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
  if (filters.start && filters.end) {
    const n = periodDays(filters);
    return `${formatRange(filters.start, filters.end)} · ${n} ${n === 1 ? "day" : "days"}`;
  }
  if (!window) return null;
  // From the window itself, not the filters: while a new period loads, the old
  // reading stays on screen and its label must name it.
  const days = Math.round(
    (Date.parse(window.window_end) - Date.parse(window.window_start)) / 86_400_000,
  );
  // A rolling window (now minus N days) touches N+1 calendar days; name the N ending today,
  // as the daily throughput chart draws them: "Last 7 days · 3 – 9 Dec", not "2 – 9 Dec".
  const first = new Date(Date.parse(window.window_end) - (days - 1) * 86_400_000).toISOString();
  return `Last ${days} days · ${formatRange(first, window.window_end)}`;
}

/** Local-calendar `YYYY-MM-DD` (never toISOString, which is UTC and shifts the day). */
export function localIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Days in the period: the window, or a custom range counted inclusively. */
export function periodDays(view: MetricsFilters): number {
  if (view.start && view.end) {
    const ms = parseLocal(view.end).getTime() - parseLocal(view.start).getTime();
    // Round: a DST change makes a local day 23 or 25 hours.
    return Math.round(ms / 86_400_000) + 1;
  }
  return view.windowDays ?? STATS_WINDOW_DAYS;
}

/**
 * The same-length period immediately before `view`, as explicit local dates.
 * A range's previous period ends the day before it starts; a window ends now,
 * so its previous period ends N days back.
 */
export function previousPeriod(view: MetricsFilters, today: Date): MetricsFilters {
  const days = periodDays(view);
  const end =
    view.start && view.end
      ? parseLocal(view.start)
      : new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const prevEnd = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate() - (view.start ? 1 : days),
  );
  const prevStart = new Date(
    prevEnd.getFullYear(),
    prevEnd.getMonth(),
    prevEnd.getDate() - (days - 1),
  );
  return {
    start: localIso(prevStart),
    end: localIso(prevEnd),
    types: view.types,
    excludeStates: view.excludeStates,
  };
}
