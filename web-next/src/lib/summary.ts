/** A paste-ready status note: team and period, the headline, then health and forecast when known. */
export function teamSummary(p: {
  team: string;
  period: string;
  headline: string;
  health: { score: number; band: string } | null;
  forecastP85: string | null;
}): string {
  return [
    p.period ? `${p.team}, ${p.period}` : p.team,
    p.headline,
    p.health ? `Health: ${p.health.score} (${p.health.band})` : null,
    p.forecastP85 ? `Forecast P85: ${p.forecastP85}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n");
}
