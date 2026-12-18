import { formatDay } from "./dates";

export interface DailyFlowCount {
  day: string;
  todo: number;
  in_progress: number;
  done: number;
}

export interface ThroughputBucket {
  start: string;
  end: string;
  completed: number;
}

/** Bugs created and completed in one bucket — start exclusive, end inclusive. */
export interface BugBucket {
  start: string;
  end: string;
  created: number;
  completed: number;
}

export interface DurationBin {
  start_days: number;
  end_days: number;
  count: number;
}

export interface OutcomeBucket {
  days: number;
  trials: number;
}

const DAY_MS = 86_400_000;
const DAY_SECONDS = 86_400;

/** A line needs three points to be a trend (F12): two draw a slope that means nothing. */
export const MIN_TREND_POINTS = 3;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "5 Nov": an axis tick (the year lives in the section's period text). */
export function tickDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

const dayStart = (iso: string) => Math.floor(Date.parse(iso) / DAY_MS) * DAY_MS;

/** The x extent every time chart in a section shares, so their dates line up (F12). */
export type XDomain = [number, number];

export function windowDomain(windowStart: string, windowEnd: string): XDomain {
  return [dayStart(windowStart), dayStart(windowEnd)];
}

const SHORT_WINDOW_DAYS = 14;

/** About `count` evenly spaced whole-day ticks across the domain, ends included. */
export function axisTicks([from, to]: XDomain, count = 5): number[] {
  const days = Math.max(1, Math.round((to - from) / DAY_MS));
  // A short window gets a whole-day step: rounding a few days into `count` ticks spaces them unevenly.
  if (days > count - 1 && days <= SHORT_WINDOW_DAYS) {
    const step = days <= 7 ? 1 : 2;
    return Array.from({ length: Math.floor(days / step) + 1 }, (_, i) => from + i * step * DAY_MS);
  }
  const steps = Math.min(count - 1, days);
  return Array.from(
    { length: steps + 1 },
    (_, i) => from + Math.round((days * i) / steps) * DAY_MS,
  );
}

export interface CfdRow {
  t: number;
  done: number;
  inProgress: number;
  todo: number;
}

/**
 * Cumulative flow rebased so the window starts at 0 for Done (F11): the bands
 * then show what the window did, not everything ever finished before it.
 */
export function cfdRows(days: DailyFlowCount[]): CfdRow[] {
  const base = days.length > 0 ? days[0].done : 0;
  return inPeriod(days).map((d) => ({
    t: dayStart(d.day),
    done: Math.max(0, d.done - base),
    inProgress: d.in_progress,
    todo: d.todo,
  }));
}

export function wipRows(days: DailyFlowCount[]) {
  return inPeriod(days).map((d) => ({ t: dayStart(d.day), wip: d.in_progress }));
}

/**
 * The history's days after the first: the window touches N+1 calendar days, and the first
 * is the CFD's baseline, so the charts show the N days the period label names.
 */
function inPeriod(days: DailyFlowCount[]): DailyFlowCount[] {
  return days.length > 1 ? days.slice(1) : days;
}

/** The daily charts' x domain: the period's N days, from the day after the window starts. */
export function periodDomain(windowStart: string, windowEnd: string): XDomain {
  return [dayStart(windowStart) + DAY_MS, dayStart(windowEnd)];
}

/** "Daily throughput" / "Weekly throughput": name the bucket; the card's chip names the window. */
export function throughputTitle(bucketDays: number): string {
  return `${bucketDays === 1 ? "Daily" : "Weekly"} throughput`;
}

/**
 * What a bucket covers, for its tooltip: "22 Nov 2026" for a day, "Week to 22 Nov 2026",
 * or "3 days to 8 Nov 2026" for a shorter oldest bucket. A bare date under a weekly
 * bar reads as that one day.
 */
export function bucketHeading(start: string, end: string): string {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS);
  const day = formatDay(end);
  if (days <= 1) return day;
  return days === 7 ? `Week to ${day}` : `${days} days to ${day}`;
}

/** True when a bucket covers fewer days than `bucketDays`: the oldest one, cut by the window's start. */
const spanDays = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS);

export const isPartialBucket = (start: string, end: string, bucketDays: number) =>
  spanDays(start, end) < bucketDays;

/**
 * A bucket's band: `label` names it on the axis ("8 Nov (2d)" when partial), `heading` in the
 * tooltip. `partial` lets the chart fade a bar that covers fewer days than its neighbours.
 */
const bucketAt = (start: string, end: string, bucketDays: number) => {
  const partial = isPartialBucket(start, end, bucketDays);
  const day = tickDay(dayStart(end));
  return {
    t: dayStart(end),
    label: partial ? `${day} (${spanDays(start, end)}d)` : day,
    heading: bucketHeading(start, end),
    partial,
  };
};

export function throughputRows(buckets: ThroughputBucket[], bucketDays: number) {
  return buckets.map((b) => ({
    ...bucketAt(b.start, b.end, bucketDays),
    completed: b.completed,
    start: b.start,
  }));
}

export function bugRows(buckets: BugBucket[], bucketDays: number) {
  return buckets.map((b) => ({
    ...bucketAt(b.start, b.end, bucketDays),
    created: b.created,
    completed: b.completed,
    start: b.start,
  }));
}

/** A lead-time histogram plus its window's exact percentiles (null when empty). */
export interface LeadTimeHistogram {
  bins: DurationBin[];
  p50_seconds: number | null;
  p85_seconds: number | null;
}

export interface DistributionRow {
  label: string;
  count: number;
  /** The bar's full date ("6 Jan 2027"), on date-labelled bars only. */
  date?: string;
  /** Lead-time bins: the span the bar covers ("7–8 days", "22 days or more"). */
  span?: string;
  /** Forecast bars: the share of simulations finished on or before this bar. */
  cumulative?: number;
}

export interface DistributionMark {
  /** The bin label the line sits on. */
  at: string;
  text: string;
}

/**
 * One bar per bin, with every bin after the one holding the 95th-percentile item
 * folded into a final "≥ Nd" bar: one outlier would otherwise stretch the axis
 * and squash the shape of the other 95% into its first few bars.
 */
export function leadTimeRows(histogram: LeadTimeHistogram): DistributionRow[] {
  const { bins } = histogram;
  const total = bins.reduce((sum, b) => sum + b.count, 0);
  const p95Rank = Math.ceil((total * 95) / 100);
  let seen = 0;
  const last = bins.findIndex((b) => (seen += b.count) >= p95Rank);
  const rows = bins.map((b) => ({
    label: `${b.start_days}d`,
    count: b.count,
    span:
      b.start_days === 0
        ? `under ${dayCount(b.end_days)}`
        : `${b.start_days}–${dayCount(b.end_days)}`,
  }));
  if (total === 0 || last === bins.length - 1) return rows;
  const tail = bins.slice(last + 1).reduce((sum, b) => sum + b.count, 0);
  const from = bins[last + 1].start_days;
  return [
    ...rows.slice(0, last + 1),
    { label: `≥ ${from}d`, count: tail, span: `${dayCount(from)} or more` },
  ];
}

const dayCount = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** "14 items took 7–8 days": the bin as a sentence, not a bare "7d" over a count. */
export function leadTimeTooltip(row: DistributionRow): string {
  return `${row.count} item${row.count === 1 ? "" : "s"} took ${row.span ?? row.label}`;
}

const worded = (name: string, seconds: number | null, format?: (s: number) => string) =>
  format && seconds != null ? `${name} · ${format(seconds)}` : name;

/** P50 and P85 on the bins holding them; one "P50 = P85" label when they share a bin (F13). */
export function percentileMarks(
  histogram: LeadTimeHistogram,
  format?: (seconds: number) => string,
): DistributionMark[] {
  const labels = histogram.bins.map((b) => `${b.start_days}d`);
  const at = (seconds: number | null) =>
    seconds == null ? undefined : labels[Math.floor(seconds / DAY_SECONDS)];
  const p50 = at(histogram.p50_seconds);
  const p85 = at(histogram.p85_seconds);
  if (p50 !== undefined && p50 === p85) return [{ at: p50, text: "P50 = P85" }];
  return [
    ...(p50 === undefined ? [] : [{ at: p50, text: worded("P50", histogram.p50_seconds, format) }]),
    ...(p85 === undefined ? [] : [{ at: p85, text: worded("P85", histogram.p85_seconds, format) }]),
  ];
}

export interface LeadTimeTrendPoint {
  captured_on: string;
  lead_time_p50_seconds: number | null;
  lead_time_p85_seconds: number | null;
}

const toDays = (seconds: number | null) =>
  seconds == null ? null : Math.round((seconds / DAY_SECONDS) * 10) / 10;

/** Snapshots that carry a lead time, as day-valued rows; the trend needs MIN_TREND_POINTS of them. */
export function trendRows(points: LeadTimeTrendPoint[]) {
  return points
    .filter((p) => p.lead_time_p50_seconds != null)
    .map((p) => ({
      t: dayStart(p.captured_on),
      p50: toDays(p.lead_time_p50_seconds),
      p85: toDays(p.lead_time_p85_seconds),
    }));
}

/** Percentile finish dates, ISO, drawn on the histogram as reference lines. */
export interface ForecastPercentiles {
  p50Date: string;
  p85Date: string;
  /** The date the EM asked about (YYYY-MM-DD); drawn only when it falls on the chart. */
  targetDate?: string;
}

/** Forecast bars labelled by finish date, plus the P50/P85/Target lines snapped onto them. */
export function forecastDistribution(
  outcomes: OutcomeBucket[],
  windowEnd: string,
  percentiles: ForecastPercentiles,
): { rows: DistributionRow[]; marks: DistributionMark[] } {
  const originDay = Date.parse(windowEnd.slice(0, 10));
  const trials = outcomes.reduce((sum, o) => sum + o.trials, 0);
  let seen = 0;
  const rows = outcomes.map((o) => ({
    label: tickDay(originDay + o.days * DAY_MS),
    date: formatDay(new Date(originDay + o.days * DAY_MS).toISOString()),
    count: o.trials,
    cumulative: (seen += o.trials) / trials,
  }));
  if (outcomes.length === 0) return { rows, marks: [] };
  // Whole calendar days between UTC dates, as the backend counts them.
  const offset = (iso: string) => Math.round((Date.parse(iso.slice(0, 10)) - originDay) / DAY_MS);
  // Snap forward to the first bucket at or after the day: a percentile can fall
  // between two occupied buckets, and a line keyed on an absent label draws nothing.
  const markAt = (iso: string, text: string): DistributionMark => {
    const index = outcomes.findIndex((o) => o.days >= offset(iso));
    return { at: rows[index === -1 ? rows.length - 1 : index].label, text };
  };
  const marks = [markAt(percentiles.p50Date, "P50"), markAt(percentiles.p85Date, "P85")];
  const target = percentiles.targetDate;
  if (target !== undefined) {
    const day = offset(target);
    if (day >= outcomes[0].days && day <= outcomes[outcomes.length - 1].days) {
      marks.push(markAt(target, "Target"));
    }
  }
  return { rows, marks };
}

/**
 * "156 of 2,000 simulations finished on 6 Jan 2027 (7.8%); 54% had finished by
 * then": a bare 156 reads as a quantity of work. A bar counts runs finishing *on*
 * its day; the running share answers "how likely by this date".
 */
export function forecastTooltip(row: DistributionRow, trials: number): string {
  const share = ((row.count / trials) * 100).toFixed(1);
  const on = `${row.count.toLocaleString("en-US")} of ${trials.toLocaleString("en-US")} simulations finished on ${row.date ?? row.label} (${share}%)`;
  return row.cumulative === undefined
    ? on
    : `${on}; ${Math.round(row.cumulative * 100)}% had finished by then`;
}
