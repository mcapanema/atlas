import { formatSeconds } from "./duration";
import type { StageReading } from "./teamSystem";

/** One decimal below 10 so 0.4 doesn't read "0"; "−" only when the shown value isn't zero. */
export function rateMeaning(perWeek: number | null): string {
  if (perWeek === null) return "—";
  const abs = Math.abs(perWeek);
  const shown = abs < 10 ? abs.toFixed(1) : String(Math.round(abs));
  return `${perWeek < 0 && Number(shown) !== 0 ? "−" : ""}${shown} a week`;
}

export function percentileMeaning(
  p50: number | null,
  p85: number | null,
  from: "created" | "started",
): string {
  if (p50 === null) return "No work finished in this period.";
  const half = `Half the work finished within ${formatSeconds(p50)} of being ${from}`;
  return p85 === null ? `${half}.` : `${half}; 85% within ${formatSeconds(p85)}.`;
}

export function loadMeaning(loadWeeks: number | null): string {
  if (loadWeeks === null) return "—";
  if (loadWeeks < 1) {
    const days = Math.max(1, Math.round(loadWeeks * 7));
    return `About ${days} ${days === 1 ? "day" : "days"} of work in progress at this pace.`;
  }
  const weeks = loadWeeks < 10 ? loadWeeks.toFixed(1) : String(Math.round(loadWeeks));
  return `About ${weeks} weeks of work in progress at this pace.`;
}

export function stageMeaning(s: StageReading): string {
  const typical = s.isWait ? "Typical wait here" : "Typical time here";
  return `${typical} · ${s.wip} here now · ${Math.round(s.share * 100)}% of in-progress time`;
}

export function forecastMeaning(remaining: number, basisDays: number): string {
  const items = remaining === 1 ? "1 remaining item is" : `${remaining} remaining items are`;
  return `85% chance the ${items} done by then, based on the last ${basisDays} days.`;
}
