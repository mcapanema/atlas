import type { BugMetrics } from "../api/metrics";

const DAY_MS = 86_400_000;
const MIN_SPIKE = 5;
const SPIKE_FACTOR = 2;

/**
 * A sentence when the latest full bucket's new bugs are far above the period's
 * usual, else null. Partial buckets (the period's ragged ends) never count.
 */
export function bugSpike(bugs: BugMetrics | undefined): string | null {
  if (bugs?.state !== "ok") return null;
  const full = bugs.buckets.filter(
    (b) => Math.round((Date.parse(b.end) - Date.parse(b.start)) / DAY_MS) === bugs.bucket_days,
  );
  const latest = bugs.buckets.at(-1);
  if (!latest || full.at(-1) !== latest) return null;
  const earlier = full.slice(0, -1);
  if (earlier.length < 2) return null;
  const mean = earlier.reduce((sum, b) => sum + b.created, 0) / earlier.length;
  // ponytail: a zero baseline has no ratio to quote, so no sentence; add a "from none" wording if wanted.
  if (mean === 0 || latest.created < MIN_SPIKE || latest.created < SPIKE_FACTOR * mean) return null;
  const ratio = Math.round(latest.created / mean);
  return bugs.bucket_days === 1
    ? `Bug inflow on the period's last day was ${ratio}× the earlier days' average`
    : `Bug inflow in the period's last week was ${ratio}× the earlier weeks' average`;
}
