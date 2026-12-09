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
  [
    "predictability",
    "Share of the window's completed items that finished within the service level: the aging percentile of cycle times over the aging history before the window. Meeting it at that percentile's own rate scores 100; at the floor in Metric rules it scores 0.",
  ],
  [
    "efficiency",
    "Flow efficiency of the items completed in the window: the share of their in-progress time that was not blocked and not in a waiting state.",
  ],
  [
    "flow",
    "Pace within the period: items completed in the recent half of the window against the half before it. Holding steady or growing scores 100.",
  ],
  [
    "stability",
    "Work in progress measured in weeks of throughput. At or under the best weeks in Metric rules scores 100; at or over the worst scores 0.",
  ],
  [
    "risk",
    "Share of in-progress items that are blocked, or in progress longer than the team's aging percentile of cycle times over its aging history (longer than the whole history, when nothing completed in it). None at risk scores 100.",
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
      // Items finished without a start have no cycle time: say so, or 32 here reads as a
      // miscount beside Throughput's 33.
      .replace(/^(\d+% of \d+) items finished within/, "$1 started items finished within")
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
const LABEL: Record<string, string> = { flow: "Pace within the period", risk: "Work not stuck" };

/** A component's display name. */
export function componentLabel(name: string): string {
  return LABEL[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

/** A component's hover definition; undefined for a name this build doesn't know. */
export function componentHelp(name: string): string | undefined {
  return COMPONENT_HELP.get(name);
}
