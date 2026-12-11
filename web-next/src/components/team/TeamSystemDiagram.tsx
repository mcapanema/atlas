import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { errorCause } from "@/lib/errorCause";
import { formatDay } from "../../lib/dates";
import { formatSeconds } from "../../lib/duration";
import {
  backlogShrinks,
  NET_PACE_HELP,
  type NetPace,
  onlyIfNothingArrives,
  rateMeaning,
  REMAINING_SHORT,
  stageMeaning,
  WONT_CLEAR,
} from "../../lib/meaning";
import type { ForecastConfidence } from "../../lib/readings";
import { slowestStage } from "../../lib/teamSystem";
import type { StageReading, TeamSystem } from "../../lib/teamSystem";
import { sampleNoteText, showsFloorNote } from "../../lib/sampleNote";
import { SectionHeading } from "./ChartCard";
import { FigureValue } from "./FigureValue";
import { InfoButton } from "./InfoButton";

/** Why this rate and Flow's Throughput can disagree: they count finished work two ways. */
const COMPLETIONS_BASIS =
  "The same count as Throughput, under Flow: each completion once, as a weekly rate. When items were moved back out of Done, the net rate (from the cumulative flow chart) shows below it; the backlog balance against arrivals uses that net rate.";

function formatForecast(iso: string): string | null {
  return Number.isNaN(new Date(iso).getTime()) ? null : formatDay(iso);
}

function NotAvailable({ why }: { why: string }) {
  return <span className="text-sm text-muted-foreground">{`Not available. ${why}`}</span>;
}

/** A query that failed: why, and how to try it again. */
type Failure = { error: unknown; retry: () => void };

/** A part that failed to load: said where it would have been, with its own retry. */
function LoadFailed({ failure, label }: { failure: Failure; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {label ? <span className="text-sm text-muted-foreground">{label}</span> : null}
      <span className="text-sm text-destructive">
        {`Couldn't load. ${errorCause(failure.error)}`.trim()}
      </span>
      <Button variant="outline" size="sm" onClick={failure.retry}>
        Try again
      </Button>
    </div>
  );
}

function Figure({ children }: { children: ReactNode }) {
  return <p className="figure">{children}</p>;
}

function Sub({ children }: { children: ReactNode }) {
  return <p className="max-w-xs text-xs text-pretty text-muted-foreground">{children}</p>;
}

function Node({
  label,
  help,
  badges,
  arrow = false,
  figure,
  children,
}: {
  label: string;
  help?: string[];
  badges?: Array<{ text: string; variant: "watch" | "secondary" }>;
  /** A chevron before the card, from `sm` up: work flows into this node from the one before. */
  arrow?: boolean;
  /** The node's number: beside the label on a phone, on its own line from `sm` up. */
  figure?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-1 items-center gap-1 sm:basis-40">
      {arrow ? (
        <ChevronRight
          aria-hidden
          className="hidden size-4 shrink-0 text-muted-foreground sm:block"
        />
      ) : null}
      <Card size="sm" className="min-w-0 flex-1">
        <CardContent className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs wrap-anywhere text-muted-foreground">{label}</span>
            {help ? <InfoButton label={label} help={help} /> : null}
            {badges?.map((b) => (
              <Badge key={b.text} variant={b.variant} size="wrap">
                {b.text}
              </Badge>
            ))}
            {figure ? <div className="ml-auto sm:ml-0 sm:basis-full">{figure}</div> : null}
          </div>
          {children}
        </CardContent>
      </Card>
    </li>
  );
}

function rateFigure(value: number | null): ReactNode {
  return value === null ? null : (
    <Figure>
      <FigureValue text={rateMeaning(value)} />
    </Figure>
  );
}

function Rate({
  value,
  why,
  meaning,
  note,
}: {
  value: number | null;
  why: string;
  meaning: string;
  note: string;
}) {
  if (value === null) return <NotAvailable why={why} />;
  return (
    <>
      <Sub>{meaning}</Sub>
      {value < 0 ? <Sub>{note}</Sub> : null}
    </>
  );
}

/**
 * The CFD's net rate (what the backlog balance uses), said only when it reads
 * differently from the Throughput rate the node leads with.
 */
function NetOfReopened({ finished, net }: { finished: number | null; net: number | null }) {
  if (finished === null || net === null || rateMeaning(net) === rateMeaning(finished)) return null;
  const why = net < 0 ? ": more items left Done than entered it" : "";
  return <Sub>{`${rateMeaning(net)} net of reopened work${why}`}</Sub>;
}

function Stage({
  s,
  ranged,
  minSample,
  longest,
}: {
  s: StageReading;
  ranged: boolean;
  minSample: number;
  /** The stage the headline names as holding items longest. */
  longest: boolean;
}) {
  const badges: Array<{ text: string; variant: "watch" | "secondary" }> = [];
  if (s.isBottleneck) badges.push({ text: "Bottleneck", variant: "watch" });
  if (longest) badges.push({ text: "Longest typical stay", variant: "secondary" });
  // Too few items: the share and median are noise, so only the count stays, with a dash in
  // the figure slot so the row keeps one shape.
  if (s.items < minSample && badges.length === 0) {
    return (
      <Node
        arrow
        label={s.state}
        figure={
          <Figure>
            <span aria-hidden>—</span>
          </Figure>
        }
      >
        <Sub>{`${s.wip} here ${ranged ? "at range end" : "now"}`}</Sub>
        <Sub>{sampleNoteText(s.items, minSample, "items")}</Sub>
      </Node>
    );
  }
  return (
    <Node
      arrow
      label={s.state}
      badges={badges}
      figure={
        <Figure>
          <FigureValue text={formatSeconds(s.medianSeconds)} />
        </Figure>
      }
    >
      <Sub>{stageMeaning(s, ranged)}</Sub>
      {showsFloorNote(s.items, minSample) ? (
        <Sub>{sampleNoteText(s.items, minSample, "items")}</Sub>
      ) : null}
    </Node>
  );
}

type ForecastNode = { date: string | null; remaining: number | null; failed: boolean };

/** The node shows a date: loaded, something remaining, and a forecast to give. */
function shownDate(node: ForecastNode): boolean {
  return !node.failed && node.remaining !== 0 && node.date !== null;
}

/** The net-pace estimate is stated only where a date is shown. */
function shownOnlyWithDate(pace: NetPace | null, node: ForecastNode): NetPace | null {
  return shownDate(node) ? pace : null;
}

function lowBadge(confidence: ForecastConfidence | undefined) {
  return confidence?.level === "low"
    ? [{ text: "Low confidence", variant: "watch" as const }]
    : undefined;
}

/**
 * The node's one line under the date: the count it covers. The odds and basis are said once,
 * in the forecast card the link opens (F7). A backlog that won't clear shows no date figure,
 * so its line carries the date as a condition.
 */
function forecastSentence(f: {
  date: string;
  remaining: number | null;
  basisDays: number | null;
  wontClear: boolean;
}): ReactNode {
  if (!f.wontClear) {
    return f.remaining === null ? null : (
      <Sub>{`${f.remaining} remaining ${f.remaining === 1 ? "item" : "items"}`}</Sub>
    );
  }
  if (f.remaining !== null && f.basisDays !== null) {
    return <Sub>{onlyIfNothingArrives(f.remaining, f.basisDays, f.date)}</Sub>;
  }
  return <Sub>Only if nothing new arrives: by {f.date}.</Sub>;
}

/** The date as a figure, or, when the backlog won't clear, the verdict first and the date as a condition. */
function ForecastDate({
  date,
  remaining,
  basisDays,
  clears,
  netPace,
}: {
  date: string;
  remaining: number | null;
  basisDays: number | null;
  clears: boolean | null;
  netPace: NetPace | null;
}) {
  const wontClear = clears === false;
  return (
    <>
      {wontClear ? (
        <p className="text-sm font-medium">{WONT_CLEAR}</p>
      ) : (
        // One date leads: the net-pace month when work keeps arriving, since that is the one
        // to repeat; P85 then sits under it with its condition. The range is in the card.
        <div className="flex flex-col gap-1">
          <Figure>
            <FigureValue text={netPace ? netPace.date : date} />
          </Figure>
          {netPace ? <Sub>{`P85 ${date} if nothing new arrives`}</Sub> : null}
        </div>
      )}
      {forecastSentence({ date, remaining, basisDays, wontClear })}
      <a href="#forecast" className="link inline-flex items-center text-xs max-sm:min-h-11">
        Forecast details
      </a>
    </>
  );
}

function Forecast({
  date,
  remaining,
  basisDays,
  confidence,
  netPace: paceIfAny,
  clears,
  failure,
  whatIf,
}: {
  date: string | null;
  remaining: number | null;
  basisDays: number | null;
  confidence?: ForecastConfidence;
  netPace: NetPace | null;
  clears: boolean | null;
  failure?: Failure;
  /** The what-if the forecast section is showing; this node stays on the actual backlog. */
  whatIf?: number | null;
}) {
  const shown = { date, remaining, failed: !!failure };
  const netPace = shownOnlyWithDate(paceIfAny, shown);
  let body: ReactNode;
  if (failure) body = <LoadFailed failure={failure} />;
  else if (remaining === 0)
    body = <p className="text-sm text-muted-foreground">Nothing remaining</p>;
  else if (date === null) {
    body = <NotAvailable why="Not enough delivery history to forecast." />;
  } else {
    body = (
      <ForecastDate
        date={date}
        remaining={remaining}
        basisDays={basisDays}
        clears={clears}
        netPace={netPace}
      />
    );
  }
  return (
    // The chain's last step, in the row like the others: full width left its right half empty.
    <Node
      arrow
      label={netPace ? "Plan on" : "P85 finish"}
      help={
        netPace
          ? [NET_PACE_HELP, "P85: 85% of simulations finished by then.", REMAINING_SHORT]
          : ["85% of simulations finished by then.", REMAINING_SHORT]
      }
      // Confidence qualifies a date: with no date on screen there is nothing to qualify.
      badges={shownDate(shown) ? lowBadge(confidence) : undefined}
    >
      {body}
      {whatIf != null && shownDate(shown) ? (
        <Sub>{`For the actual ${remaining} items. Forecast details assumes ${whatIf}.`}</Sub>
      ) : null}
    </Node>
  );
}

/**
 * `bugsFailure` / `forecastFailure` are given only when that query failed.
 * `rangeEnd`: a custom range's last day (ISO), at which its stage counts are taken.
 */
export function TeamSystemDiagram({
  system,
  rangeEnd = null,
  bugsFailure,
  forecastFailure,
  confidence,
  netPace = null,
  whatIf = null,
}: {
  system: TeamSystem;
  rangeEnd?: string | null;
  netPace?: NetPace | null;
  /** The remaining-items what-if in the URL (?assume=), if any. */
  whatIf?: number | null;
  confidence?: ForecastConfidence;
  bugsFailure?: Failure;
  forecastFailure?: Failure;
}) {
  const { bugShare, wip } = system;
  const ranged = rangeEnd !== null;
  const longest = slowestStage(system);
  const placed = system.stages.reduce((sum, s) => sum + s.wip, 0);
  const forecastDate = system.forecastP85 === null ? null : formatForecast(system.forecastP85);
  return (
    <div className="flex flex-col gap-3">
      <SectionHeading id="how-work-moves">How work moves</SectionHeading>
      {rangeEnd ? (
        <p className="text-sm text-muted-foreground">
          Stages as of {formatDay(rangeEnd)}, the range&apos;s last day. The forecast is as of
          today.
        </p>
      ) : null}
      <ol
        role="list"
        aria-label="How work moves through the team"
        className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start"
      >
        <Node label="Arrivals" figure={rateFigure(system.arrivalsPerWeek)}>
          <Rate
            value={system.arrivalsPerWeek}
            why="Too few days of history in this window."
            meaning="New work coming in, average week in this period."
            note="net of reopened work"
          />
        </Node>
        {system.stages.map((s) => (
          <Stage
            key={s.state}
            s={s}
            ranged={ranged}
            minSample={system.minSample}
            longest={s === longest}
          />
        ))}
        <Node
          label="Completions"
          arrow
          figure={rateFigure(system.finishedPerWeek ?? system.completionsPerWeek)}
          help={[COMPLETIONS_BASIS]}
        >
          <Rate
            value={system.finishedPerWeek ?? system.completionsPerWeek}
            why="Too few days of history in this window."
            meaning="Work finished, average week in this period: Throughput's count."
            note="more items left Done than entered it"
          />
          <NetOfReopened finished={system.finishedPerWeek} net={system.completionsPerWeek} />
        </Node>
        <Forecast
          date={forecastDate}
          remaining={system.forecastRemaining}
          basisDays={system.forecastBasisDays}
          confidence={confidence}
          netPace={netPace}
          clears={backlogShrinks(system.arrivalsPerWeek, system.completionsPerWeek)}
          failure={forecastFailure}
          whatIf={whatIf}
        />
      </ol>
      {placed < wip && system.stages.length > 0 ? (
        // Queue counts replay each item's state events; an in-progress item with none can't be placed.
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          {wip - placed} of the {wip} items in progress have no state history, so no stage shows
          them.
        </p>
      ) : null}
      {bugsFailure ? (
        <LoadFailed label="Bug share" failure={bugsFailure} />
      ) : bugShare === null ? null : (
        <p className="text-sm text-muted-foreground">
          {Math.round(bugShare * 100)}% of completed work was bugs
        </p>
      )}
    </div>
  );
}
