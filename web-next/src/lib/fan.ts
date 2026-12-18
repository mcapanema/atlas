import type { OutcomeBucket, XDomain } from "./chartData";

const DAY_MS = 86_400_000;
/** The finished-work run-up before today: fixed, so a what-if moves only the forecast. */
export const RUNUP_DAYS = 14;
/** Room after the P95 day, so the outer band ends inside the chart. */
const TAIL_DAYS = 2;

export interface FanRow {
  t: number;
  /** Items finished since the period's start: the actual line, up to today. */
  done?: number;
  /** The median path from today to the P50 finish day. */
  p50?: number;
  /** The P15 to P85 band. */
  inner?: [number, number];
  /** The P5 to P95 band. */
  outer?: [number, number];
}

export interface Fan {
  rows: FanRow[];
  domain: XDomain;
  /** Finished so far plus the remaining items: where every path ends. */
  target: number;
  finishDays: Record<"p05" | "p15" | "p50" | "p85" | "p95", number>;
  /** The P50, P85 and P95 finish days, as worded reference lines. */
  marks: { text: string; t: number }[];
}

/** The first finish day by which `share` of the simulations had finished. */
function finishDay(outcomes: OutcomeBucket[], share: number): number {
  const total = outcomes.reduce((sum, o) => sum + o.trials, 0);
  let seen = 0;
  for (const o of outcomes) {
    seen += o.trials;
    if (seen >= share * total) return o.days;
  }
  return outcomes[outcomes.length - 1].days;
}

/**
 * The forecast as a fan: finished work so far, then from today one straight path per
 * percentile to the remaining work's finish day, nested as P5–P95 and P15–P85 bands around
 * the median. ponytail: a straight path to each finish day, not the simulations' own daily
 * paths (the API returns finish days only); return per-day quantiles if the bands' shape
 * ever needs to be exact.
 */
export function forecastFan(i: {
  /** The forecast basis's daily cumulative Done counts, oldest first. */
  history: { day: string; done: number }[];
  outcomes: OutcomeBucket[];
  windowEnd: string;
  remaining: number;
}): Fan | null {
  if (i.outcomes.length === 0 || i.history.length === 0) return null;
  const origin = Date.parse(i.windowEnd.slice(0, 10));
  const finishDays = {
    p05: finishDay(i.outcomes, 0.05),
    p15: finishDay(i.outcomes, 0.15),
    p50: finishDay(i.outcomes, 0.5),
    p85: finishDay(i.outcomes, 0.85),
    p95: finishDay(i.outcomes, 0.95),
  };
  // ponytail: a fixed two-week run-up; a long one dwarfs the fan, and tying it to the
  // forecast's length moved the history whenever the what-if changed.
  const from = origin - RUNUP_DAYS * DAY_MS;
  const shown = i.history.filter((d) => Date.parse(d.day) >= from);
  if (shown.length === 0) return null;
  const base = shown[0].done;
  const rows: FanRow[] = shown
    .map((d) => ({ t: Date.parse(d.day), done: d.done - base }))
    .filter((r) => r.t < origin);
  const now = shown[shown.length - 1].done - base;
  const target = now + i.remaining;
  const along = (day: number, finish: number) =>
    finish <= 0 ? target : now + i.remaining * Math.min(1, day / finish);
  for (let day = 0; day <= finishDays.p95; day += 1) {
    rows.push({
      t: origin + day * DAY_MS,
      ...(day === 0 ? { done: now } : {}),
      p50: along(day, finishDays.p50),
      inner: [along(day, finishDays.p85), along(day, finishDays.p15)],
      outer: [along(day, finishDays.p95), along(day, finishDays.p05)],
    });
  }
  const at = (day: number) => origin + day * DAY_MS;
  const marks = (["p50", "p85", "p95"] as const).map((k) => ({
    text: k.toUpperCase(),
    t: at(finishDays[k]),
  }));
  return {
    rows,
    domain: [rows[0].t, at(finishDays.p95 + TAIL_DAYS)],
    target,
    finishDays,
    marks,
  };
}
