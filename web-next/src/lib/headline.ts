import type { DeliveryHealth, DurationStats, FlowMetrics } from "../api/metrics";
import { formatSeconds } from "./duration";
import { backlogShrinks, NET_THRESHOLD } from "./meaning";
import { longerBelowFloor, slowestStage, type TeamSystem } from "./teamSystem";

export const REGRESSION_THRESHOLD = 0.25;
/** A duration must add at least this share of the lead-time P85 to count; a big percentage of a tiny figure is noise. */
export const MIN_ADDED_SHARE = 0.25;
/** Fewer completions in either period are too few to call a change a regression. */
export const MIN_REGRESSION_COMPLETED = 10;

export interface Headline {
  /** What got worse, in the watch tone; null when nothing did. */
  risk: string | null;
  rest: string;
}

/** The figure that worsened most against the previous period, worsened by at least 25% and, for durations, by at least `MIN_ADDED_SHARE` of the current lead time P85. */
export function worstRegression(
  now: FlowMetrics,
  previous: FlowMetrics | undefined,
): string | null {
  if (!previous) return null;
  if (now.completed < MIN_REGRESSION_COMPLETED || previous.completed < MIN_REGRESSION_COMPLETED) {
    return null;
  }
  const floor = MIN_ADDED_SHARE * (now.lead_time?.p85_seconds ?? 0);
  const candidates = [
    ...durations("Lead time", now.lead_time, previous.lead_time, floor),
    ...durations("Cycle time", now.cycle_time, previous.cycle_time, floor),
    ...durations("Queue time", now.queue_time, previous.queue_time, floor),
    worsening("Throughput", [now.completed, previous.completed], "down"),
  ];
  const worst = candidates.reduce<Worsening | null>(
    (best, c) => (c && c.size >= REGRESSION_THRESHOLD && c.size > (best?.size ?? 0) ? c : best),
    null,
  );
  return worst
    ? `${worst.label} ${worst.dir} ${Math.round(worst.size * 100)}% (${worst.before} → ${worst.after})`
    : null;
}

interface Worsening {
  label: string;
  size: number;
  dir: "up" | "down";
  /** The previous and current values, formatted for the sentence. */
  before: string;
  after: string;
}

/** How much worse `cur` is than `prev`, as a share of `prev`; null when it can't be said. */
function worsening(
  label: string,
  [cur, prev]: [number, number],
  dir: "up" | "down",
  fmt: (n: number) => string = String,
): Worsening | null {
  if (!prev) return null;
  const size = (dir === "up" ? cur - prev : prev - cur) / prev;
  return { label, size, dir, before: fmt(prev), after: fmt(cur) };
}

/** P50 and P85 candidates, each dropped when it added fewer than `floor` seconds. */
function durations(
  label: string,
  cur: DurationStats | null,
  prev: DurationStats | null,
  floor: number,
) {
  if (!cur || !prev) return [];
  const added = (c: number, p: number) => c - p >= floor;
  return [
    added(cur.p50_seconds, prev.p50_seconds)
      ? worsening(`${label} P50`, [cur.p50_seconds, prev.p50_seconds], "up", formatSeconds)
      : null,
    added(cur.p85_seconds, prev.p85_seconds)
      ? worsening(`${label} P85`, [cur.p85_seconds, prev.p85_seconds], "up", formatSeconds)
      : null,
  ];
}

/** Whether the backlog trend is the lead: not shrinking while work remains. */
function backlogLeads({ arrivalsPerWeek, completionsPerWeek, forecastRemaining }: TeamSystem) {
  return backlogShrinks(arrivalsPerWeek, completionsPerWeek) === false && forecastRemaining !== 0;
}

function riskSentence(
  system: TeamSystem,
  signals: { regression: string | null; bugSpike: string | null; comparedWith: string },
): string | null {
  const { arrivalsPerWeek: a, completionsPerWeek: c } = system;
  const parts: string[] = [];
  if (backlogLeads(system)) {
    // backlogShrinks is false only when both rates are known
    parts.push(
      (c ?? 0) - (a ?? 0) <= -NET_THRESHOLD
        ? "The backlog is growing: arrivals outpace completions"
        : "The backlog isn't shrinking: arrivals keep pace with completions",
    );
  } else if (signals.regression) {
    parts.push(`${signals.regression} vs ${signals.comparedWith}`);
  }
  if (signals.bugSpike) {
    parts.push(
      parts.length ? signals.bugSpike.replace(/^./, (ch) => ch.toLowerCase()) : signals.bugSpike,
    );
  }
  return parts.length ? `${parts.join("; ")}.` : null;
}

/** The sentence naming the stage that holds items longest, or null when no stage has enough items. */
function stageClause(system: TeamSystem): string | null {
  const s = slowestStage(system);
  if (!s) return null;
  const scope = longerBelowFloor(system, s) ? " among stages with enough items" : "";
  return `${s.state} holds items longest${scope}, ${formatSeconds(s.medianSeconds)} typical.`;
}

/** What follows a risk: a healthy score named beside it, so the two never read as a contradiction, then the stage clause. */
function riskRest(
  system: TeamSystem,
  healthy: DeliveryHealth | null,
  backlogLeads: boolean,
): string {
  const clause = stageClause(system) ?? "";
  if (!healthy) return clause;
  const score = Math.round(healthy.score ?? 0);
  const still = backlogLeads
    ? `Health scores ${score} but doesn't score the backlog trend`
    : `Health still scores ${score}`;
  return clause ? `${still}; ${clause}` : `${still}.`;
}

/** Leads with what got worse; the calm sentence only when nothing did. Never states a number the inputs don't carry. */
export function teamHeadline(
  system: TeamSystem,
  health: DeliveryHealth | undefined,
  signals: { regression: string | null; bugSpike: string | null; comparedWith: string },
): Headline {
  // A silent team is not a calm one: say so, where a risk would be.
  if (!system.arrivalsPerWeek && !system.completionsPerWeek && system.wip === 0) {
    return {
      risk: "No work finished or in progress in this period.",
      rest: "Check the team's connector, or pick a longer period.",
    };
  }
  const risk = riskSentence(system, signals);
  const healthy = health?.band === "healthy" && health.score !== null ? health : null;
  if (risk) return { risk, rest: riskRest(system, healthy, backlogLeads(system)) };
  const clause = stageClause(system);
  const lead = healthy ? `Healthy (${Math.round(healthy.score ?? 0)}).` : null;
  const rest = [lead, clause].filter(Boolean).join(" ");
  return { risk, rest: rest || "Flow is steady." };
}
