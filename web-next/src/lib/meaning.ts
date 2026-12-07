import type { ThroughputBucket } from "./chartData";
import { formatDay } from "./dates";
import { formatSeconds } from "./duration";
import type { StageReading } from "./teamSystem";

/** One decimal below 10 so 0.4 doesn't read "0"; "−" only when the shown value isn't zero. */
export function rateMeaning(perWeek: number | null): string {
  if (perWeek === null) return "—";
  const abs = Math.abs(perWeek);
  const shown = abs < 10 ? abs.toFixed(1) : String(Math.round(abs));
  return `${perWeek < 0 && Number(shown) !== 0 ? "−" : ""}${shown} a week`;
}

/**
 * How far the P85 sits from the P50: "P85 is 2.4× the P50." The gap is what a manager weighs
 * when promising dates (`dates`), and what a narrower process would shrink.
 */
export function spreadMeaning(p50: number | null, p85: number | null, dates = false): string {
  if (p50 === null || p85 === null) return "No work finished in this period.";
  if (p50 === 0) return `Half the work took no measurable time; 85% within ${formatSeconds(p85)}.`;
  const ratio = p85 / p50;
  if (ratio < 1.05) return "P85 matches the P50: little spread.";
  const shown = ratio.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return `P85 is ${shown}× the P50.${dates ? " The wider the gap, the harder dates are to promise." : ""}`;
}

/** The load sentence without its full stop, so a health reason can carry it inline. */
export function loadPhrase(loadWeeks: number): string {
  if (loadWeeks === 0) return "No work in progress";
  const days = Math.max(1, Math.round(loadWeeks * 7));
  if (loadWeeks < 1 && days < 7) {
    return `About ${days} ${days === 1 ? "day" : "days"} of work in progress at this pace`;
  }
  // One decimal only while the rounded value is below 10; "1.0" is just 1.
  const tenths = Math.round(loadWeeks * 10) / 10;
  const weeks = loadWeeks < 1 ? 1 : tenths < 10 ? tenths : Math.round(loadWeeks);
  return `About ${weeks} ${weeks === 1 ? "week" : "weeks"} of work in progress at this pace`;
}

/** The diagram's load line; names its basis (net completions), which is not the Throughput card. */
export function loadMeaning(loadWeeks: number | null): string {
  if (loadWeeks === null) return "—";
  return `${loadPhrase(loadWeeks)}${loadWeeks === 0 ? "" : " (net completions over the period)"}.`;
}

/** `ranged`: a custom range, whose stage counts are taken at its end, not today. The share is the card's figure. */
export function stageMeaning(s: StageReading, ranged = false): string {
  const typical = s.isWait ? "typical wait here" : "typical time here";
  const when = ranged ? "at range end" : "now";
  return `of in-progress time · ${typical} ${formatSeconds(s.medianSeconds)} · ${s.wip} here ${when}`;
}

export function forecastMeaning(remaining: number, basisDays: number): string {
  const items = remaining === 1 ? "1 remaining item is" : `${remaining} remaining items are`;
  return `85% chance the ${items} done by then if nothing new arrives, based on the last ${basisDays} ${basisDays === 1 ? "day" : "days"}.`;
}

/** Arrivals at or above this share of completions make "if nothing new arrives" a stretch. */
export const ARRIVALS_FLAG_SHARE = 0.8;

export const NO_NEW_WORK = "Assumes no new work";

/** The net pace behind a forecast that ignores arrivals; null when arrivals are too low to matter. */
export function netFlowDetail(
  arrivalsPerWeek: number | null,
  completionsPerWeek: number | null,
): string | null {
  if (arrivalsPerWeek === null || completionsPerWeek === null || completionsPerWeek <= 0) {
    return null;
  }
  if (arrivalsPerWeek < ARRIVALS_FLAG_SHARE * completionsPerWeek) return null;
  const net = completionsPerWeek - arrivalsPerWeek;
  return net < 0.5
    ? "Arrivals keep pace with completions, so the backlog isn't shrinking."
    : `The backlog shrinks by about ${rateMeaning(net)} net.`;
}

/** What the forecast's Remaining counts (the forecasting service's open count and remaining rules). */
export const REMAINING_HELP =
  "Items not yet done or canceled that the forecast counts: by default every open item, from triage and backlog to in progress, narrowed by the remaining rules in Metric rules and by the type and state filters.";

/** REMAINING_HELP, short, for the diagram's forecast node. */
export const REMAINING_SHORT =
  "Remaining: open items not yet done or canceled, as Metric rules count them.";

/** A daily bucket ends at the next midnight, so name its start; a week reads "to" its end. */
export function throughputSentence(bucket: ThroughputBucket, bucketDays: number): string {
  if (bucketDays === 1) return `${bucket.completed} finished on ${formatDay(bucket.start)}`;
  return `${bucket.completed} finished in the week to ${formatDay(bucket.end)}`;
}
