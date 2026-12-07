import { formatDay } from "@/lib/dates";

/** A paste-ready status note: team and period, the headline, then health and forecast when known. */
export function teamSummary(p: {
  team: string;
  period: string;
  headline: string;
  health: { score: number; band: string } | null;
  forecastP85: string | null;
  /** False when the backlog isn't shrinking: the page then says the work won't clear. */
  forecastClears?: boolean | null;
}): string {
  const forecast =
    p.forecastClears === false
      ? `Forecast P85: won't clear at this pace (${p.forecastP85} only if nothing new arrives)`
      : `Forecast P85: ${p.forecastP85}`;
  return [
    p.period ? `${p.team}, ${p.period}` : p.team,
    p.headline,
    p.health ? `Health: ${p.health.score} (${p.health.band})` : null,
    p.forecastP85 ? forecast : null,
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
  forecast: { completion: { p85_date: string } | null } | undefined;
  clears: boolean | null;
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
  });
}
