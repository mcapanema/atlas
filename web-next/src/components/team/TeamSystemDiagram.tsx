import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorCause } from "@/lib/errorCause";
import { formatDay } from "../../lib/dates";
import {
  backlogShrinks,
  forecastMeaning,
  netFlowDetail,
  netPaceEstimate,
  NO_NEW_WORK,
  onlyIfNothingArrives,
  rateMeaning,
  REMAINING_SHORT,
  stageMeaning,
  WONT_CLEAR,
} from "../../lib/meaning";
import type { ForecastConfidence } from "../../lib/readings";
import type { StageReading, TeamSystem } from "../../lib/teamSystem";
import { sampleNoteText, showsFloorNote } from "../../lib/sampleNote";
import { SectionHeading } from "./ChartCard";
import { HelpLabel } from "./HelpLabel";

function formatForecast(iso: string): string | null {
  return Number.isNaN(new Date(iso).getTime()) ? null : formatDay(iso);
}

function NotAvailable({ why }: { why: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="text-sm text-muted-foreground" />}>
        Not available
      </TooltipTrigger>
      <TooltipContent>{why}</TooltipContent>
    </Tooltip>
  );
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
        Retry
      </Button>
    </div>
  );
}

function Figure({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xl font-medium tabular-nums">{children}</p>;
}

function Sub({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const width = wide ? "max-w-prose" : "max-w-xs";
  return <p className={`${width} text-xs text-pretty text-muted-foreground`}>{children}</p>;
}

function Node({
  label,
  help,
  badges,
  arrow = false,
  wide = false,
  figure,
  children,
}: {
  label: string;
  help?: string;
  badges?: string[];
  /** A chevron before the card, from `sm` up: work flows into this node from the one before. */
  arrow?: boolean;
  /** Starts its own row from `sm` up, with no chevron: the node whose text needs the room. */
  wide?: boolean;
  /** The node's number: beside the label on a phone, on its own line from `sm` up. */
  figure?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      className={`flex min-w-0 flex-1 items-center gap-1 ${wide ? "sm:basis-full" : "sm:basis-40"}`}
    >
      {arrow && !wide ? (
        <ChevronRight
          aria-hidden
          className="hidden size-4 shrink-0 text-muted-foreground sm:block"
        />
      ) : null}
      <Card size="sm" className="min-w-0 flex-1">
        <CardContent className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs wrap-anywhere text-muted-foreground">
              {help ? <HelpLabel label={label} help={[help]} /> : label}
            </span>
            {badges?.map((b) => (
              <Badge key={b} variant="watch" size="wrap">
                {b}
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
  return value === null ? null : <Figure>{rateMeaning(value)}</Figure>;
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

function Stage({ s, ranged, minSample }: { s: StageReading; ranged: boolean; minSample: number }) {
  return (
    <Node
      arrow
      label={s.state}
      badges={s.isBottleneck ? ["Bottleneck"] : undefined}
      figure={<Figure>{Math.round(s.share * 100)}%</Figure>}
    >
      <Sub>{stageMeaning(s, ranged)}</Sub>
      {showsFloorNote(s.items, minSample) ? (
        <Sub>{sampleNoteText(s.items, minSample, "items")}</Sub>
      ) : null}
    </Node>
  );
}

/** The no-new-work assumption is stated only where a date is shown: badge and sentence share this guard. */
function shownOnlyWithDate(
  detail: string | null,
  node: { date: string | null; remaining: number | null; failed: boolean },
): string | null {
  return !node.failed && node.remaining !== 0 && node.date !== null ? detail : null;
}

function forecastSentence(f: {
  date: string;
  remaining: number | null;
  basisDays: number | null;
  wontClear: boolean;
}): ReactNode {
  if (f.remaining !== null && f.basisDays !== null) {
    const { remaining, basisDays } = f;
    return (
      <Sub wide>
        {f.wontClear
          ? onlyIfNothingArrives(remaining, basisDays, f.date)
          : forecastMeaning(remaining, basisDays)}
      </Sub>
    );
  }
  return f.wontClear ? <Sub wide>Only if nothing new arrives: by {f.date}.</Sub> : null;
}

/** The date as a figure, or, when the backlog won't clear, the verdict first and the date as a condition. */
function ForecastDate({
  date,
  remaining,
  basisDays,
  clears,
  netDetail,
  estimate,
}: {
  date: string;
  remaining: number | null;
  basisDays: number | null;
  clears: boolean | null;
  netDetail: string | null;
  estimate: string | null;
}) {
  const wontClear = clears === false;
  return (
    <>
      {wontClear ? <p className="text-sm font-medium">{WONT_CLEAR}</p> : <Figure>{date}</Figure>}
      {estimate ? <Sub wide>{estimate}</Sub> : null}
      {forecastSentence({ date, remaining, basisDays, wontClear })}
      {netDetail ? <Sub wide>{netDetail}</Sub> : null}
    </>
  );
}

function Forecast({
  date,
  remaining,
  basisDays,
  confidence,
  netDetail: netDetailIfAny,
  estimate: estimateIfAny,
  clears,
  failure,
}: {
  date: string | null;
  remaining: number | null;
  basisDays: number | null;
  confidence?: ForecastConfidence;
  netDetail: string | null;
  estimate: string | null;
  clears: boolean | null;
  failure?: Failure;
}) {
  const shown = { date, remaining, failed: !!failure };
  const netDetail = shownOnlyWithDate(netDetailIfAny, shown);
  const estimate = shownOnlyWithDate(estimateIfAny, shown);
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
        netDetail={netDetail}
        estimate={estimate}
      />
    );
  }
  return (
    <Node
      wide
      label="Forecast P85"
      help={REMAINING_SHORT}
      badges={[
        ...(confidence?.level === "low" ? ["Low confidence"] : []),
        ...(netDetail ? [NO_NEW_WORK] : []),
      ]}
    >
      {body}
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
}: {
  system: TeamSystem;
  rangeEnd?: string | null;
  confidence?: ForecastConfidence;
  bugsFailure?: Failure;
  forecastFailure?: Failure;
}) {
  const { bugShare, wip } = system;
  const ranged = rangeEnd !== null;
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
          <Stage key={s.state} s={s} ranged={ranged} minSample={system.minSample} />
        ))}
        <Node label="Completions" arrow figure={rateFigure(system.completionsPerWeek)}>
          <Rate
            value={system.completionsPerWeek}
            why="Too few days of history in this window."
            meaning="Work finished, average week in this period."
            note="more items left Done than entered it"
          />
        </Node>
        <Forecast
          date={forecastDate}
          remaining={system.forecastRemaining}
          basisDays={system.forecastBasisDays}
          confidence={confidence}
          netDetail={netFlowDetail(system.arrivalsPerWeek, system.completionsPerWeek)}
          estimate={netPaceEstimate(
            system.forecastRemaining,
            system.arrivalsPerWeek,
            system.completionsPerWeek,
          )}
          clears={backlogShrinks(system.arrivalsPerWeek, system.completionsPerWeek)}
          failure={forecastFailure}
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
