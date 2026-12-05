import type { DeliveryHealth, HealthComponent } from "@/api/metrics";
import { Card, CardContent } from "@/components/ui/card";
import { componentHelp, plainReason } from "@/lib/health";
import { BandWord, ScoreBar, type Tone } from "./BandWord";
import { HelpLabel } from "./HelpLabel";

type Band = HealthComponent["band"];

const TONE: Record<Band, Tone> = { healthy: "healthy", warning: "watch", critical: "breach" };
const WORD: Record<Band, string> = { healthy: "Healthy", warning: "Warning", critical: "Critical" };

const OVERALL_HELP =
  "Weighted average of the scored components, 0–100. Weights and the healthy and warning cutoffs are the team's Metric rules; a component with too few items behind it is left out.";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Component({ c }: { c: HealthComponent }) {
  const help = componentHelp(c.name);
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm">
          {help ? <HelpLabel label={cap(c.name)} help={[help]} /> : cap(c.name)}
        </span>
        <span className="font-mono text-sm tabular-nums">
          {c.score}
          <span className="text-xs text-muted-foreground">/100</span>
        </span>
      </div>
      <ScoreBar score={c.score} tone={TONE[c.band]} />
      <p className="text-xs text-muted-foreground">
        <BandWord tone={TONE[c.band]}>{WORD[c.band]}</BandWord>
        {" · "}
        {plainReason(c.reason)}
      </p>
    </li>
  );
}

/**
 * Delivery health: the overall score and band word, then each component as a
 * bar with its plain-language reason, so a weak one on a healthy team shows.
 */
export function HealthStrip({ health, period }: { health: DeliveryHealth; period: string | null }) {
  const { score, band } = health;
  return (
    <section aria-label="Delivery health">
      <Card>
        <CardContent className="flex flex-col gap-4">
          {score == null || band == null ? (
            // The health floor (health_min_sample) leaves small or idle teams unscored.
            <p className="text-sm text-muted-foreground">
              Health not scored yet: too few items completed or in progress to score it.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <div role="group" aria-label="Overall health" className="flex items-baseline gap-2">
                  <h2 className="text-sm font-medium">
                    <HelpLabel label="Health" help={[OVERALL_HELP]} />
                  </h2>
                  <span className="font-mono text-2xl font-medium tabular-nums">{score}</span>
                  <span className="text-xs text-muted-foreground">/100</span>
                  <BandWord tone={TONE[band]}>{WORD[band]}</BandWord>
                </div>
                {period ? <span className="text-xs text-muted-foreground">{period}</span> : null}
              </div>
              <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-5">
                {health.components.map((c) => (
                  <Component key={c.name} c={c} />
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
