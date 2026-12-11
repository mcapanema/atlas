import type { DeliveryHealth, HealthComponent } from "@/api/metrics";
import { Card, CardContent } from "@/components/ui/card";
import { compareToPrevious } from "@/lib/deltas";
import { HEALTH_DROP_POINTS } from "@/lib/headline";
import { componentHelp, componentLabel, plainReason } from "@/lib/health";
import { SectionHeading } from "./ChartCard";
import { BandWord, ScoreBar, type Tone } from "./BandWord";
import { DeltaRow } from "./DeltaRow";
import { InfoButton, type Help } from "./InfoButton";

type Band = HealthComponent["band"];

const TONE: Record<Band, Tone> = { healthy: "healthy", warning: "watch", critical: "breach" };
const WORD: Record<Band, string> = { healthy: "Healthy", warning: "Warning", critical: "Critical" };

const OVERALL_HELP =
  "Weighted average of the scored components, 0–100. Weights and the healthy and warning cutoffs are the team's Metric rules; a component with too few items behind it is left out.";

// Static strings, so Tailwind sees every class: a column per component, none left empty.
const COLUMNS: Record<number, string> = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 xl:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
  5: "sm:grid-cols-2 xl:grid-cols-5",
};

/**
 * The overall band word. A healthy score that fell by the headline's drop rule reads
 * "Healthy · falling" in the watch tone: green beside an alarm is two answers.
 */
function OverallWord({
  band,
  score,
  before,
}: {
  band: Band;
  score: number;
  before: number | null;
}) {
  const falling = band === "healthy" && before !== null && before - score >= HEALTH_DROP_POINTS;
  return falling ? (
    <BandWord tone="watch">Healthy · falling</BandWord>
  ) : (
    <BandWord tone={TONE[band]}>{WORD[band]}</BandWord>
  );
}

/** The overall rule, then each scored component by name: one popover, not one icon per bar. */
function healthHelp(components: HealthComponent[]): Help[] {
  const named = components.flatMap((c) => {
    const text = componentHelp(c.name);
    return text ? [[componentLabel(c.name), text] as const] : [];
  });
  return [OVERALL_HELP, ...named];
}

function Component({ c }: { c: HealthComponent }) {
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm">{componentLabel(c.name)}</span>
        <span className="font-mono text-sm tabular-nums">
          {c.score}
          <span className="font-sans text-xs text-muted-foreground">/100</span>
        </span>
      </div>
      <ScoreBar score={c.score} tone={TONE[c.band]} />
      <p className="text-xs text-pretty text-muted-foreground">
        {c.band === "healthy" ? null : (
          <>
            <BandWord tone={TONE[c.band]}>{WORD[c.band]}</BandWord>
            {" · "}
          </>
        )}
        {plainReason(c.reason)}
      </p>
    </li>
  );
}

/**
 * Health: the overall score and band word, then each component as a
 * bar with its plain-language reason, so a weak one on a healthy team shows.
 */
export function HealthStrip({
  health,
  previous,
  days,
  clears,
}: {
  health: DeliveryHealth;
  /** The previous period's health; loading or failing only drops the change. */
  previous?: DeliveryHealth;
  days: number;
  /** Whether the backlog clears at the current pace; false earns a line, health doesn't score it. */
  clears?: boolean | null;
}) {
  const { score, band } = health;
  const before = previous?.score ?? null;
  const delta =
    score == null || before === null
      ? null
      : compareToPrevious(score / 100, before / 100, "higher", days, "points");
  return (
    <section aria-label="Health" className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <SectionHeading>Health</SectionHeading>
        <InfoButton label="Health" help={healthHelp(health.components)} />
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4">
          {score == null || band == null ? (
            // The health floor (health_min_sample) leaves small or idle teams unscored.
            <p className="text-sm text-muted-foreground">
              Health not scored yet: too few items completed or in progress to score it.
            </p>
          ) : (
            <>
              <div role="group" aria-label="Overall health" className="flex items-baseline gap-2">
                <span className="figure-lg">{score}</span>
                <span className="font-sans text-xs text-muted-foreground">/100</span>
                <OverallWord band={band} score={score} before={before} />
              </div>
              {delta && <DeltaRow delta={delta} />}
              {clears === false && band !== "healthy" && (
                <p className="text-sm text-muted-foreground">
                  Health doesn't score whether the backlog shrinks, and in this period it isn't.
                </p>
              )}
              <ul
                className={`grid gap-x-6 gap-y-4 ${COLUMNS[health.components.length] ?? COLUMNS[5]}`}
              >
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
