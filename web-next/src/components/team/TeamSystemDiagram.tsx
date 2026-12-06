import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDay } from "../../lib/dates";
import { formatSeconds } from "../../lib/duration";
import {
  forecastMeaning,
  loadMeaning,
  rateMeaning,
  REMAINING_SHORT,
  stageMeaning,
} from "../../lib/meaning";
import type { StageReading, TeamSystem } from "../../lib/teamSystem";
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

/** A part that failed to load: said where it would have been, with its own retry. */
function LoadFailed({ onRetry, label }: { onRetry: () => void; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {label ? <span className="text-sm text-muted-foreground">{label}</span> : null}
      <span className="text-sm text-destructive">Couldn&apos;t load</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function Figure({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xl font-medium tabular-nums">{children}</p>;
}

function Sub({ children }: { children: ReactNode }) {
  return <p className="max-w-xs text-xs text-pretty text-muted-foreground">{children}</p>;
}

function Node({
  label,
  help,
  badge,
  bottleneck,
  children,
}: {
  label: string;
  help?: string;
  badge?: string;
  bottleneck?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={`min-w-0 flex-1 basis-40 rounded-xl ${bottleneck ? "ring-2 ring-primary" : ""}`}>
      <Card size="sm" className="h-full">
        <CardContent className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs wrap-anywhere text-muted-foreground">
              {help ? <HelpLabel label={label} help={[help]} /> : label}
            </span>
            {badge ? <Badge>{badge}</Badge> : null}
          </div>
          {children}
        </CardContent>
      </Card>
    </li>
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
      <Figure>{rateMeaning(value)}</Figure>
      <Sub>{meaning}</Sub>
      {value < 0 ? <Sub>{note}</Sub> : null}
    </>
  );
}

function Stage({ s, ranged }: { s: StageReading; ranged: boolean }) {
  return (
    <Node
      label={s.state}
      badge={s.isBottleneck ? "Bottleneck" : undefined}
      bottleneck={s.isBottleneck}
    >
      <Figure>{formatSeconds(s.medianSeconds)}</Figure>
      <Sub>{stageMeaning(s, ranged)}</Sub>
    </Node>
  );
}

function Forecast({
  date,
  remaining,
  basisDays,
  onRetry,
}: {
  date: string | null;
  remaining: number | null;
  basisDays: number | null;
  onRetry?: () => void;
}) {
  let body: ReactNode;
  if (onRetry) body = <LoadFailed onRetry={onRetry} />;
  else if (remaining === 0)
    body = <p className="text-sm text-muted-foreground">Nothing remaining</p>;
  else if (date === null) {
    body = <NotAvailable why="Not enough delivery history to forecast." />;
  } else {
    body = (
      <>
        <Figure>{date}</Figure>
        {remaining === null || basisDays === null ? null : (
          <Sub>{forecastMeaning(remaining, basisDays)}</Sub>
        )}
      </>
    );
  }
  return (
    <Node label="Forecast P85" help={REMAINING_SHORT}>
      {body}
    </Node>
  );
}

/**
 * `onRetryBugs` / `onRetryForecast` are given only when that query failed.
 * `ranged`: a custom range, whose stage counts are taken at its end.
 */
export function TeamSystemDiagram({
  system,
  ranged = false,
  onRetryBugs,
  onRetryForecast,
}: {
  system: TeamSystem;
  ranged?: boolean;
  onRetryBugs?: () => void;
  onRetryForecast?: () => void;
}) {
  const { loadWeeks, bugShare, wip } = system;
  const placed = system.stages.reduce((sum, s) => sum + s.wip, 0);
  const forecastDate = system.forecastP85 === null ? null : formatForecast(system.forecastP85);
  return (
    <div className="flex flex-col gap-3">
      <ol role="list" aria-label="How work moves through the team" className="flex flex-wrap gap-3">
        <Node label="Arrivals">
          <Rate
            value={system.arrivalsPerWeek}
            why="Too few days of history in this window."
            meaning="New work coming in, average week in this period."
            note="net of reopened work"
          />
        </Node>
        {system.stages.map((s) => (
          <Stage key={s.state} s={s} ranged={ranged} />
        ))}
        <Node label="Completions">
          <Rate
            value={system.completionsPerWeek}
            why="Too few days of history in this window."
            meaning="Work finished, average week in this period."
            note="more items left Done than entered it"
          />
          {loadWeeks === null ? (
            <NotAvailable why="Load needs a positive completion rate." />
          ) : (
            <Sub>{loadMeaning(loadWeeks)}</Sub>
          )}
        </Node>
        <Forecast
          date={forecastDate}
          remaining={system.forecastRemaining}
          basisDays={system.forecastBasisDays}
          onRetry={onRetryForecast}
        />
      </ol>
      {placed < wip && system.stages.length > 0 ? (
        // Queue counts replay each item's state events; an in-progress item with none can't be placed.
        <p className="max-w-prose text-sm text-pretty text-muted-foreground">
          The stages above place {placed} of the {wip} items in progress by the state their history
          shows now; the rest can&rsquo;t be placed.
        </p>
      ) : null}
      {onRetryBugs ? (
        <LoadFailed label="Bug share" onRetry={onRetryBugs} />
      ) : bugShare === null ? null : (
        <p className="text-sm text-muted-foreground">
          {Math.round(bugShare * 100)}% of completed work was bugs
        </p>
      )}
    </div>
  );
}
