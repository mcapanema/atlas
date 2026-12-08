import { formatDay } from "@/lib/dates";

type ForecastLine = {
  forecastP85: string | null;
  /** False when the backlog isn't shrinking: the page then says the work won't clear. */
  forecastClears?: boolean | null;
  /** A custom range is selected, so "this pace" is the range's pace. */
  ranged?: boolean;
  /** The page shows its "Low confidence" badge. */
  lowConfidence?: boolean;
  /** The forecast has nothing left to forecast: no date, no caveat. */
  nothingRemaining?: boolean;
  /** The net-pace sentence, appended to the dated line (not the won't-clear one). */
  estimate?: string | null;
};

/** The estimate as a parenthetical clause: lower-cased, no final full stop. */
function estimateClause(estimate: string | null | undefined): string | null {
  return estimate ? estimate.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) : null;
}

/** The forecast's line, or null when there is nothing to say. */
function forecastLine(p: ForecastLine): string | null {
  if (p.nothingRemaining) return "Forecast: nothing remaining";
  if (!p.forecastP85) return null;
  const low = p.lowConfidence ? "low confidence" : null;
  if (p.forecastClears !== false) {
    const estimate = estimateClause(p.estimate);
    const notes = [estimate, low].filter(Boolean);
    const date = estimate ? `${p.forecastP85} if nothing new arrives` : p.forecastP85;
    return `Forecast P85: ${date}${notes.length ? ` (${notes.join("; ")})` : ""}`;
  }
  const pace = p.ranged ? "the selected range's pace" : "this pace";
  const caveats = [`${p.forecastP85} only if nothing new arrives`, low].filter(Boolean);
  return `Forecast P85: won't clear at ${pace} (${caveats.join("; ")})`;
}

/** A paste-ready status note: team and period, the headline, then health and forecast when known. */
export function teamSummary(
  p: ForecastLine & {
    team: string;
    period: string;
    headline: string;
    health: { score: number; band: string } | null;
  },
): string {
  return [
    p.period ? `${p.team}, ${p.period}` : p.team,
    p.headline,
    p.health ? `Health: ${p.health.score} (${p.health.band})` : null,
    forecastLine(p),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

/** The page's summary from what its queries hold: null until a headline exists; a missing health score or forecast drops only its line. */
export function pageSummary(i: {
  team: string;
  period: string | null;
  headline: { risk: string | null; rest: string } | null;
  health: { score: number | null; band: string | null } | undefined;
  forecast: { remaining: number; completion: { p85_date: string } | null } | undefined;
  clears: boolean | null;
  ranged: boolean;
  lowConfidence: boolean;
  estimate: string | null;
}): string | null {
  if (!i.headline) return null;
  const { score, band } = i.health ?? { score: null, band: null };
  const p85 = i.forecast?.completion?.p85_date;
  return teamSummary({
    team: i.team,
    period: i.period ?? "",
    headline: [i.headline.risk, i.headline.rest].filter(Boolean).join(" "),
    health: score !== null && band ? { score, band } : null,
    forecastP85: p85 ? formatDay(p85) : null,
    forecastClears: i.clears,
    ranged: i.ranged,
    lowConfidence: i.lowConfidence,
    nothingRemaining: i.forecast?.remaining === 0,
    estimate: i.estimate,
  });
}
