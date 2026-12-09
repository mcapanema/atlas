import type { ThroughputBucket } from "./chartData";
import { formatDay, MONTHS } from "./dates";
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

/** `ranged`: a custom range, whose stage counts are taken at its end, not today. The share is the card's figure. */
export function stageMeaning(s: StageReading, ranged = false): string {
  const typical = s.isWait ? "typical wait here" : "typical time here";
  const when = ranged ? "at range end" : "now";
  return `of in-progress time · ${typical} ${formatSeconds(s.medianSeconds)} · ${s.wip} here ${when}`;
}

function remainingItems(remaining: number): string {
  return remaining === 1 ? "1 remaining item is" : `${remaining} remaining items are`;
}

function lastDays(basisDays: number): string {
  return `the last ${basisDays} ${basisDays === 1 ? "day" : "days"}`;
}

export function forecastMeaning(remaining: number, basisDays: number): string {
  return `85% chance the ${remainingItems(remaining)} done by then if nothing new arrives, based on ${lastDays(basisDays)}.`;
}

/** forecastMeaning for beside a date already captioned "if nothing new arrives": names the date, since another date may sit between them. */
export function forecastMeaningCaptioned(
  remaining: number,
  basisDays: number,
  date: string,
): string {
  return `85% chance the ${remainingItems(remaining)} done by ${date}, based on ${lastDays(basisDays)}.`;
}

export const WONT_CLEAR = "Won't clear at this pace";

/** The forecast date worded as conditional, for a backlog that isn't shrinking. */
export function onlyIfNothingArrives(remaining: number, basisDays: number, date: string): string {
  return `Only if nothing new arrives: 85% chance the ${remainingItems(remaining)} done by ${date}, based on ${lastDays(basisDays)}.`;
}

/** Net weekly change at or beyond which the backlog counts as shrinking or growing. */
export const NET_THRESHOLD = 0.5;

/** Whether completions outpace arrivals; null when either rate is unknown or nothing moves; false when nothing completes while work arrives. */
export function backlogShrinks(
  arrivalsPerWeek: number | null,
  completionsPerWeek: number | null,
): boolean | null {
  if (arrivalsPerWeek === null || completionsPerWeek === null) return null;
  if (completionsPerWeek <= 0) return arrivalsPerWeek > 0 ? false : null;
  return completionsPerWeek - arrivalsPerWeek >= NET_THRESHOLD;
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
  const net = completionsPerWeek - arrivalsPerWeek;
  // Also flag whenever the backlog isn't shrinking, so a "won't clear" verdict always has its net sentence.
  if (arrivalsPerWeek < ARRIVALS_FLAG_SHARE * completionsPerWeek && net >= NET_THRESHOLD)
    return null;
  if (net >= NET_THRESHOLD)
    return `The backlog shrinks by about ${rateMeaning(net)} net in this period.`;
  if (net <= -NET_THRESHOLD) {
    return `Arrivals outpace completions, so the backlog grows by about ${rateMeaning(-net)} net in this period.`;
  }
  return "Arrivals keep pace with completions in this period, so the backlog isn't shrinking.";
}

export type NetPace = { weeks: number; date: string };

/** How long the backlog takes at the net pace, for a near-tie where the no-new-work date is a stretch; null when netFlowDetail stays quiet or the backlog won't clear. */
export function netPace(
  remaining: number | null,
  arrivalsPerWeek: number | null,
  completionsPerWeek: number | null,
  today: Date,
): NetPace | null {
  if (!remaining || arrivalsPerWeek === null || completionsPerWeek === null) return null;
  if (completionsPerWeek <= 0 || arrivalsPerWeek < ARRIVALS_FLAG_SHARE * completionsPerWeek) {
    return null;
  }
  const net = completionsPerWeek - arrivalsPerWeek;
  if (net < NET_THRESHOLD) return null;
  const weeks = Math.ceil(remaining / net);
  const at = new Date(today.getTime() + weeks * 7 * 86_400_000);
  return { weeks, date: `~${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}` };
}

export function netPaceCaption(p: NetPace): string {
  return `at this period's net pace, about ${p.weeks} ${p.weeks === 1 ? "week" : "weeks"}`;
}

export const NET_PACE_HELP =
  "Remaining items divided by this period's net weekly pace (completions minus arrivals). A rough month, not a simulation.";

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
