import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import type { DoraBand, DoraMetrics } from "@/api/metrics";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatSeconds } from "@/lib/duration";
import { BandWord, type Tone } from "./BandWord";
import { SectionHeading } from "./ChartCard";
import { FigureValue } from "./FigureValue";
import { InfoButton, type Help } from "./InfoButton";

const WORD: Record<DoraBand, string> = {
  elite: "Elite",
  high: "High",
  medium: "Medium",
  low: "Low",
};
const TONE: Record<DoraBand, Tone> = {
  elite: "healthy",
  high: "healthy",
  medium: "watch",
  low: "breach",
};

const SECTION_HELP =
  "DORA's four keys from the team's mapped repositories over the selected window. Failed changes include deployments that errored and incidents (issues with an incident label).";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function Key({
  label,
  meaning,
  value,
  band,
  sample,
  min,
  tooFew,
  children,
}: {
  label: string;
  meaning: string;
  value: string;
  band: DoraBand | null;
  sample: number;
  min: number;
  tooFew: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
      {/* Defined in the section's one popover, not by an icon per key. */}
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex flex-col gap-1">
        <span className="figure">
          <FigureValue text={value} />
        </span>
        <span className="max-w-xs text-xs text-pretty text-muted-foreground">{meaning}</span>
        <span className="text-xs text-muted-foreground">
          {band === null ? (
            `Too few ${tooFew} (${sample} of ${min})`
          ) : (
            <>
              <BandWord tone={TONE[band]}>{WORD[band]}</BandWord> · {children}
            </>
          )}
        </span>
      </dd>
    </div>
  );
}

/** Each key defined by name, in the section's one popover. */
function keyHelp(phrase: string): Help[] {
  return [
    ["Deploy frequency", `Successful deployments to production per week ${phrase}.`],
    ["Change lead time", "Median time from a change's first commit to its deployment."],
    [
      "Change failure rate",
      "Share of finished deployments that failed or were followed by an incident.",
    ],
    [
      "Time to restore",
      "Median time to recover: from an incident opening to its resolution, or from a failed deployment to the next successful one.",
    ],
  ];
}

/** DORA: four keys, each a value, its band word and its sample. */
export function DoraSection({
  data,
  window,
  phrase,
}: {
  data: DoraMetrics;
  window: string;
  phrase: string;
}) {
  const min = data.min_sample;
  const lead = data.lead_time_median_seconds;
  const rate = data.change_failure_rate;
  const restore = data.restore_median_seconds;
  if (data.codebases === 0) {
    // Nothing to measure: one muted line, not a full-width card.
    return (
      <section aria-label="DORA" className="flex flex-col gap-4">
        <SectionHeading>DORA</SectionHeading>
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          No repositories are mapped to this team, so delivery performance (DORA) isn&rsquo;t
          measured.{" "}
          <Link to="/connectors" className="link text-foreground">
            Map a repository to this team on the Connectors page
          </Link>{" "}
          to measure it.
        </p>
      </section>
    );
  }
  return (
    <section aria-label="DORA" className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <SectionHeading>DORA</SectionHeading>
        <InfoButton label="DORA" help={[SECTION_HELP, ...keyHelp(phrase)]} />
        <Badge variant="outline">{window}</Badge>
      </div>
      <Card>
        <CardContent>
          <dl className="flex flex-wrap gap-x-6 gap-y-4">
            <Key
              label="Deploy frequency"
              meaning="Successful deployments to production, per week."
              value={`${data.deploys_per_week.toFixed(1)} / week`}
              band={data.deploy_frequency_band}
              sample={data.deployments}
              min={min}
              tooFew="deployments"
            >
              {plural(data.deployments, "deployment")}
            </Key>
            <Key
              label="Change lead time"
              meaning="Typical time from a change's first commit to it being deployed."
              value={lead === null || data.lead_time_changes === 0 ? "—" : formatSeconds(lead)}
              band={data.lead_time_band}
              sample={data.lead_time_changes}
              min={min}
              tooFew="changes"
            >
              {plural(data.lead_time_changes, "change")}
            </Key>
            <Key
              label="Change failure rate"
              meaning="Share of deployments that failed or were followed by an incident."
              value={
                rate === null || data.finished_deployments === 0
                  ? "—"
                  : `${Math.round(rate * 100)}%`
              }
              band={data.change_failure_band}
              sample={data.finished_deployments}
              min={min}
              tooFew="deployments"
            >
              {data.failed_deployments} of {plural(data.finished_deployments, "deployment")} failed
            </Key>
            <Key
              label="Time to restore"
              meaning="Typical time to recover from a failure or incident."
              value={restore === null || data.restores === 0 ? "—" : formatSeconds(restore)}
              band={data.restore_band}
              sample={data.restores}
              min={min}
              tooFew="restores"
            >
              {plural(data.restores, "restore")}
            </Key>
          </dl>
        </CardContent>
      </Card>
    </section>
  );
}
