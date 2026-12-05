import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatSeconds } from "../../lib/duration";
import type { StageReading, TeamSystem } from "../../lib/teamSystem";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const rate = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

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

function Figure({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xl font-medium tabular-nums">{children}</p>;
}

function Sub({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs text-muted-foreground">{children}</p>;
}

function Node({
  label,
  badge,
  bottleneck,
  children,
}: {
  label: string;
  badge?: string;
  bottleneck?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={`min-w-40 flex-1 rounded-xl ${bottleneck ? "ring-2 ring-primary" : ""}`}>
      <Card size="sm" className="h-full">
        <CardContent className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs break-words text-muted-foreground">{label}</span>
            {badge ? <Badge>{badge}</Badge> : null}
          </div>
          {children}
        </CardContent>
      </Card>
    </li>
  );
}

function Rate({ value, why }: { value: number | null; why: string }) {
  if (value === null) return <NotAvailable why={why} />;
  return (
    <>
      <Figure>
        {rate(value)} <span className="text-xs text-muted-foreground">/wk</span>
      </Figure>
      {value < 0 ? <Sub>net of reopened work</Sub> : null}
    </>
  );
}

function Stage({ s }: { s: StageReading }) {
  return (
    <Node
      label={s.state}
      badge={s.isBottleneck ? "Bottleneck" : undefined}
      bottleneck={s.isBottleneck}
    >
      <Figure>{formatSeconds(s.medianSeconds)}</Figure>
      <Sub>
        {s.isWait ? "median wait" : "median time"} {"·"} {s.wip} now {"·"}{" "}
        {Math.round(s.share * 100)}% of cycle
      </Sub>
    </Node>
  );
}

export function TeamSystemDiagram({ system }: { system: TeamSystem }) {
  const { forecastP85, loadWeeks, bugShare } = system;
  return (
    <div className="flex flex-col gap-3">
      <ol aria-label="How work moves through the team" className="flex flex-wrap gap-3">
        <Node label="Arrivals">
          <Rate value={system.arrivalsPerWeek} why="Too few days of history in this window." />
        </Node>
        {system.stages.map((s) => (
          <Stage key={s.state} s={s} />
        ))}
        <Node label="Completions">
          <Rate value={system.completionsPerWeek} why="Too few days of history in this window." />
          {loadWeeks === null ? (
            <NotAvailable why="Load needs a positive completion rate." />
          ) : (
            <Sub>{loadWeeks.toFixed(1)} weeks of work in flight</Sub>
          )}
        </Node>
        <Node label="Forecast P85">
          {forecastP85 === null ? (
            <NotAvailable why="No completion forecast has been run for this team." />
          ) : (
            <Figure>{dateFormat.format(new Date(forecastP85))}</Figure>
          )}
        </Node>
      </ol>
      {bugShare === null ? null : (
        <p className="text-sm text-muted-foreground">
          {Math.round(bugShare * 100)}% of completed work was bugs
        </p>
      )}
    </div>
  );
}
