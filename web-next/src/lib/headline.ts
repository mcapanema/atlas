import type { DeliveryHealth } from "../api/metrics";
import type { TeamSystem } from "./teamSystem";

const ARRIVALS_MARGIN = 1.1;

/** One sentence; never states a number the inputs don't carry. */
export function teamHeadline(system: TeamSystem, health: DeliveryHealth | undefined): string {
  const { arrivalsPerWeek: a, completionsPerWeek: c, bottleneck } = system;
  if (a !== null && c !== null && a > 0 && a > c * ARRIVALS_MARGIN) {
    return bottleneck
      ? `Arrivals exceed completions, and ${bottleneck} is the constraint.`
      : "Arrivals exceed completions.";
  }
  if (!bottleneck) return "Flow is steady.";
  if (health?.band === "healthy" && health.score !== null) {
    return `Healthy (${Math.round(health.score)}) — watch the ${bottleneck} queue.`;
  }
  return `${bottleneck} is the constraint and it sets the forecast.`;
}
