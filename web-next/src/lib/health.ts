/**
 * Delivery-health reading shared by the Executive and Team dashboards.
 * Pure — no React.
 */

import type { DeliveryHealth, HealthComponent } from "@/api/metrics";

import { loadPhrase } from "./meaning";

/** Warning and critical need an EM's attention; healthy and unscored don't. */
export function isAtRisk(health: DeliveryHealth | undefined): boolean {
  return health?.band === "critical" || health?.band === "warning";
}

/** The `count` lowest-scoring components — why a team scores where it does. */
export function weakestComponents(health: DeliveryHealth, count: number): HealthComponent[] {
  return [...health.components].sort((a, b) => a.score - b.score).slice(0, count);
}

// How each component is scored. These mirror app/domain/metrics/health.py;
// the scales and weights they name are the team's Metric rules.
const COMPONENT_HELP = new Map<string, string>([
  // One plain sentence each (F11): the scales behind them are in Metric rules.
  [
    "predictability",
    "Share of finished items that took no longer than the team's usual cycle time (its P85 by default, set in Metric rules).",
  ],
  ["efficiency", "Share of finished items' in-progress time that was not blocked and not waiting."],
  [
    "flow",
    "Items finished in the period's second half against its first; steady or growing scores 100.",
  ],
  [
    "stability",
    "Work in progress as the time it takes to finish at the period's pace; less is steadier, with limits set in Metric rules.",
  ],
  [
    "risk",
    "Share of in-progress items that are blocked or older than the team's usual cycle time; none scores 100.",
  ],
]);

/**
 * The backend's reason in plain words (F10): the aging limit says what it
 * means, and any remaining percentile is written P85, never p85.
 */
export function plainReason(reason: string): string {
  return (
    reason
      .replace(
        /(\d+ of \d+ in-progress items) blocked or aging past cycle p(\d+)/,
        "$1 are blocked or older than $2% of recent cycle times",
      )
      // Name the cohort and its window: items finished without a start have no cycle time,
      // so 31 here otherwise reads as a third count beside Throughput's 33.
      .replace(
        /^(\d+%) of (\d+) items finished within (.+?) \(/,
        "Of the $2 items finished in this period with a start, $1 took $3 or less (",
      )
      .replace(
        / \(cycle p(\d+) of the (\d+) days before\)/,
        ", the P$1 cycle time of the $2 days before",
      )
      .replace(
        /completed (\d+) recently vs (\d+) in the prior half-window/,
        (_, recent: string, prior: string) => throughputTrend(Number(recent), Number(prior)),
      )
      .replace(
        /throughput grew from 0 to (\d+) in the recent half-window/,
        "finished $1 in this period's second half, none in its first",
      )
      // Health's pace is completions over the period's tracked days, not the diagram's net Done
      // growth, so it names its basis; a zero load has no pace to name.
      .replace(/WIP equals ([\d.]+) weeks of throughput/, (_, weeks: string) =>
        Number(weeks) === 0
          ? loadPhrase(0)
          : `${loadPhrase(Number(weeks))} (completions per day over the period)`,
      )
      .replace(/\bp(\d+)\b/g, "P$1")
      .replace(/^./, (ch) => ch.toUpperCase())
  );
}

/** Pace within the period as a change between the period's halves, not two bare counts. */
function throughputTrend(recent: number, prior: number): string {
  if (recent === prior)
    return `As many finished in this period's second half as its first (${recent} vs ${prior})`;
  const percent = Math.round((Math.abs(recent - prior) / prior) * 100);
  return `${percent}% ${recent > prior ? "more" : "fewer"} finished in this period's second half than its first (${recent} vs ${prior})`;
}

// Every component scores higher as it gets better, so each name says the good direction:
// "Risk" with a green bar at 73 read backwards.
// Each also says what it measures: "Stability" was explained as days of WIP.
const LABEL: Record<string, string> = {
  flow: "Pace not slowing",
  stability: "WIP not piling up",
  risk: "Work not stuck",
};

/** A component's display name. */
export function componentLabel(name: string): string {
  return LABEL[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

/** A component's hover definition; undefined for a name this build doesn't know. */
export function componentHelp(name: string): string | undefined {
  return COMPONENT_HELP.get(name);
}
