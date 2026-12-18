import type { DeliveryHealth, DurationStats, FlowMetrics } from "../api/metrics";
import { percentOrTimes } from "./deltas";
import { formatSeconds } from "./duration";
import { backlogShrinks, NET_THRESHOLD } from "./meaning";
import { longerBelowFloor, slowestStage, type TeamSystem } from "./teamSystem";

export const REGRESSION_THRESHOLD = 0.25;
/** A duration must add at least this share of the lead-time P85 to count; a big percentage of a tiny figure is noise. */
export const MIN_ADDED_SHARE = 0.25;
/** Fewer completions in either period are too few to call a change a regression. */
export const MIN_REGRESSION_COMPLETED = 10;
/** A health score this many points below the previous period's is never called Healthy. */
export const HEALTH_DROP_POINTS = 10;

export interface Headline {
  /** What got worse, in the watch tone; null when nothing did. */
  risk: string | null;
  rest: string;
  /** The id of the figure the risk names (a tile, Health or the forecast), for a link. */
  target?: string;
}

/** A stat tile's anchor id: "Blocked time" → "blocked-time". */
export const tileId = (label: string) => label.toLowerCase().replace(/\s+/g, "-");

const TILE = /^(Lead time|Cycle time|Queue time|Blocked time|Throughput)\b/;

/** Where the lead clause's figure lives on the page; undefined for a bug spike alone. */
function targetOf(lead: string | null): string | undefined {
  if (lead?.startsWith("The backlog")) return "forecast";
  if (lead?.startsWith("Health fell")) return "health";
  const tile = lead ? TILE.exec(lead)?.[1] : undefined;
  return tile ? tileId(tile) : undefined;
}

interface Signals {
  regression: string | null;
  bugSpike: string | null;
  comparedWith: string;
  /** The previous period's health score, when known. */
  healthBefore?: number | null;
}

type Drop = { was: number; now: number };

/** A rise of this multiple or more is said as its two values, not as "N×". */
const ABSOLUTE_FROM_RATIO = 10;

/**
 * The figure that worsened most against the previous period, worsened by at least 25% and,
 * for durations (blocked time included), by at least `MIN_ADDED_SHARE` of the current lead time P85.
 */
export function worstRegression(
  now: FlowMetrics,
  previous: FlowMetrics | undefined,
): string | null {
  if (!previous) return null;
  if (now.completed < MIN_REGRESSION_COMPLETED || previous.completed < MIN_REGRESSION_COMPLETED) {
    return null;
  }
  const floor = MIN_ADDED_SHARE * (now.lead_time?.p85_seconds ?? 0);
  const blocked: [number, number] = [now.blocked_seconds, previous.blocked_seconds];
  const candidates = [
    ...durations("Lead time", now.lead_time, previous.lead_time, floor),
    ...durations("Cycle time", now.cycle_time, previous.cycle_time, floor),
    ...durations("Queue time", now.queue_time, previous.queue_time, floor),
    blocked[0] - blocked[1] >= floor
      ? worsening("Blocked time", blocked, "up", formatSeconds)
      : null,
    worsening("Throughput", [now.completed, previous.completed], "down"),
  ];
  const worst = candidates.reduce<Worsening | null>(
    (best, c) => (c && c.size >= REGRESSION_THRESHOLD && c.size > (best?.size ?? 0) ? c : best),
    null,
  );
  if (!worst) return null;
  // From a tiny base the multiple is the loudest word and says little ("over 100×" from
  // 13m): give the two values instead.
  if (worst.dir === "up" && worst.ratio >= ABSOLUTE_FROM_RATIO) {
    return `${worst.label} rose from ${worst.before} to ${worst.after}`;
  }
  const amount = percentOrTimes(worst.ratio, worst.size * 100);
  return `${worst.label} ${worst.dir} ${amount} (${worst.before} → ${worst.after})`;
}

interface Worsening {
  label: string;
  size: number;
  /** Current over previous, for the "5.5×" wording the tiles use. */
  ratio: number;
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
  return { label, size, ratio: cur / prev, dir, before: fmt(prev), after: fmt(cur) };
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

/** The fall in health when it is `HEALTH_DROP_POINTS` or more; else null. */
function healthDrop(health: DeliveryHealth | undefined, before: number | null | undefined) {
  if (health?.score == null || before == null) return null;
  const drop: Drop = { was: Math.round(before), now: Math.round(health.score) };
  return drop.was - drop.now >= HEALTH_DROP_POINTS ? drop : null;
}

/** Whether the backlog trend is the lead: not shrinking while work remains. */
function backlogLeads({ arrivalsPerWeek, completionsPerWeek, forecastRemaining }: TeamSystem) {
  return backlogShrinks(arrivalsPerWeek, completionsPerWeek) === false && forecastRemaining !== 0;
}

/** The lead clause: the backlog trend, else the worst regression, else a health drop. */
function leadClause(system: TeamSystem, signals: Signals, drop: Drop | null): string | null {
  const { arrivalsPerWeek: a, completionsPerWeek: c } = system;
  if (backlogLeads(system)) {
    // backlogShrinks is false only when both rates are known
    return (c ?? 0) - (a ?? 0) <= -NET_THRESHOLD
      ? "The backlog is growing: arrivals outpace completions"
      : "The backlog isn't shrinking: arrivals keep pace with completions";
  }
  if (signals.regression) return `${signals.regression} vs ${signals.comparedWith}`;
  if (drop) {
    const fell = drop.was - drop.now;
    return `Health fell ${fell} points (${drop.was} → ${drop.now}) vs ${signals.comparedWith}`;
  }
  return null;
}

function riskSentence(lead: string | null, bugSpike: string | null): string | null {
  const parts = lead ? [lead] : [];
  if (bugSpike) {
    parts.push(parts.length ? bugSpike.replace(/^./, (ch) => ch.toLowerCase()) : bugSpike);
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

/**
 * What follows a risk: the health score named beside it, so the two never read as a
 * contradiction (a fall said once, where the risk did not say it), then the stage clause.
 */
function riskRest(
  system: TeamSystem,
  health: { healthy: DeliveryHealth | null; drop: Drop | null; dropSaid: boolean },
  backlogLeads: boolean,
): string {
  const clause = stageClause(system) ?? "";
  const { healthy, drop, dropSaid } = health;
  let lead: string | null = null;
  if (drop && !dropSaid) lead = `Health fell to ${drop.now} from ${drop.was}`;
  else if (healthy && !drop) {
    const score = Math.round(healthy.score ?? 0);
    lead = backlogLeads
      ? `Health scores ${score} but doesn't score the backlog trend`
      : `Health still scores ${score}`;
  }
  if (!lead) return clause;
  return clause ? `${lead}; ${clause}` : `${lead}.`;
}

// A silent team is not a calm one: say so, where a risk would be.
const SILENT: Headline = {
  risk: "No work finished or in progress in this period.",
  rest: "Check the team's connector, or pick a longer period.",
};
const isSilent = (s: TeamSystem) => !s.arrivalsPerWeek && !s.completionsPerWeek && s.wip === 0;

/** Leads with what got worse; the calm sentence only when nothing did. Never states a number the inputs don't carry. */
export function teamHeadline(
  system: TeamSystem,
  health: DeliveryHealth | undefined,
  signals: Signals,
): Headline {
  if (isSilent(system)) return SILENT;
  const drop = healthDrop(health, signals.healthBefore);
  const lead = leadClause(system, signals, drop);
  const risk = riskSentence(lead, signals.bugSpike);
  const healthy = health?.band === "healthy" && health.score !== null ? health : null;
  if (risk) {
    const dropSaid = drop !== null && lead?.startsWith("Health fell") === true;
    const rest = riskRest(system, { healthy, drop, dropSaid }, backlogLeads(system));
    return { risk, rest, target: targetOf(lead) };
  }
  const clause = stageClause(system);
  const calm = healthy ? `Healthy (${Math.round(healthy.score ?? 0)}).` : null;
  const rest = [calm, clause].filter(Boolean).join(" ");
  return { risk, rest: rest || "Flow is steady." };
}
