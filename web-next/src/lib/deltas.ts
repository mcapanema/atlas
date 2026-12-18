/** Which direction of change is good for a figure. */
export type Better = "lower" | "higher" | "neither";

export type Delta =
  | { kind: "none" }
  | { kind: "same"; text: string }
  | { kind: "change"; text: string; tone: "better" | "worse" | "neutral" };

/**
 * The change versus the previous period. Percent change by default; "points"
 * for a 0–1 ratio. An "instant" figure (WIP) reads "N days earlier". Under 5% (or 1 point) reads as the same. Up from zero reads
 * "↑ from 0"; zero against zero is the same.
 */
// eslint-disable-next-line max-params -- the positional signature is the contract the stat cards call
export function compareToPrevious(
  current: number | null,
  previous: number | null,
  better: Better,
  days: number,
  unit: "percent" | "points" = "percent",
  of: "period" | "instant" = "period",
): Delta {
  if (current === null || previous === null) return { kind: "none" };
  const { label, same } = wording(days, of);
  const diff = current - previous;
  if (previous === 0) {
    // No percentage of zero: "↑ from 0", or the same when both are zero.
    if (diff === 0) return { kind: "same", text: same };
    return { kind: "change", text: `↑ from 0 vs ${label}`, tone: toneOf(true, better) };
  }
  const points = unit === "points";
  const size = (points ? Math.abs(diff) : Math.abs(diff) / previous) * 100;
  if (size < (points ? 1 : 5)) return { kind: "same", text: same };
  const up = diff > 0;
  const amount = points ? `${Math.round(size)} pts` : percentOrTimes(current / previous, size);
  return {
    kind: "change",
    text: `${up ? "↑" : "↓"} ${amount} vs ${label}`,
    tone: toneOf(up, better),
  };
}

/**
 * "190%", or a multiple from 3x up: on a small base a percent like "38527%" is
 * the loudest text on the card and says nothing. Over 100x the base is noise.
 */
export function percentOrTimes(ratio: number, percent: number): string {
  if (ratio < 3) return `${Math.round(percent)}%`;
  if (ratio > 100) return "over 100×";
  const times = ratio < 10 ? Math.round(ratio * 10) / 10 : Math.round(ratio);
  return `${times}×`;
}

function wording(days: number, of: "period" | "instant") {
  const span = days === 1 ? "1 day" : `${days} days`;
  if (of === "instant")
    return { label: `${span} earlier`, same: `About the same as ${span} earlier` };
  const label = days === 1 ? "previous day" : `previous ${days} days`;
  return { label, same: `About the same as the ${label}` };
}

function toneOf(up: boolean, better: Better): "better" | "worse" | "neutral" {
  if (better === "neither") return "neutral";
  return up === (better === "higher") ? "better" : "worse";
}
