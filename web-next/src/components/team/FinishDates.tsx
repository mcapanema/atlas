import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { formatDay } from "@/lib/dates";
import { NET_PACE_HELP, REMAINING_HELP, netPaceCaption, type NetPace } from "@/lib/meaning";
import { FigureValue } from "./FigureValue";
import type { Help } from "./InfoButton";

/** The net-pace date's label: the date to plan on when work keeps arriving. */
const PLAN_ON = "Plan on (net pace)";

/** Each figure's definition, named, for the forecast card's one info popover. */
// eslint-disable-next-line react-refresh/only-export-components -- static help text the card shows beside these figures; it holds no state a hot reload could lose
export const FINISH_HELP: readonly Help[] = [
  ["Remaining", REMAINING_HELP],
  [PLAN_ON, NET_PACE_HELP],
  ["P50 finish", "Half the simulations finished by this date, if nothing new arrives."],
  [
    "P85 finish",
    "85% of simulations finished by then, if nothing new arrives. The date to commit to when little work arrives.",
  ],
  ["P95 finish", "95% of simulations finished by then, if nothing new arrives."],
];

/** Open state types in the tracker's order, named as the team sees them. */
const OPEN_STATES: [string, string][] = [
  ["triage", "Triage"],
  ["backlog", "Backlog"],
  ["unstarted", "To do"],
  ["started", "In progress"],
];

/** "Backlog and Triage": the open states the remaining rule leaves out, or null if unknown. */
function uncounted(counted: string[] | undefined): string | null {
  if (!counted) return null;
  const names = OPEN_STATES.filter(([t]) => !counted.includes(t)).map(([, name]) => name);
  if (names.length === 0) return null;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * Why Remaining is smaller than the open work the CFD shows, as a sentence of its own:
 * a large share left out is the first question a reader of the forecast gets.
 */
function LeftOut({
  remaining,
  open,
  counted,
}: {
  remaining: number;
  open: number | undefined;
  counted: string[] | undefined;
}) {
  if (open === undefined || open <= remaining) return null;
  const states = uncounted(counted);
  return (
    <p className="max-w-prose text-sm text-pretty">
      Counts {remaining} of {open} open items. The team's{" "}
      <Link to="/metric-rules" className="link">
        Metric rules
      </Link>{" "}
      leave out the other {open - remaining}
      {states ? `: those in ${states}` : ""}.
    </p>
  );
}

function Date3({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="figure">
        <FigureValue text={value} />
      </dd>
      {note ? <dd className="text-sm text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

export function FinishDates({
  remaining,
  completion,
  pace,
  actual,
  open,
  counted,
}: {
  remaining: number;
  /** Open items today, every open state: the CFD's To do plus In progress. */
  open?: number;
  /** The open state types Remaining counts (the forecast's counted_state_types). */
  counted?: string[];
  completion: { p50_date: string; p85_date: string; p95_date: string };
  pace: NetPace | null;
  /** The real backlog, when a what-if replaced it: the figure is then marked as assumed. */
  actual?: number;
}) {
  const assumed = actual !== undefined;
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        <Date3
          label={assumed ? "Remaining (assumed)" : "Remaining"}
          value={String(remaining)}
          note={assumed ? `Actual: ${actual}` : null}
        />
        {/* When work keeps arriving, the date to plan on leads: the percentiles after it assume
            nothing new arrives, which the verdict above says once. */}
        {pace ? (
          <Date3
            label={PLAN_ON}
            value={pace.date}
            note={netPaceCaption(pace).replace(/^./, (c) => c.toUpperCase())}
          />
        ) : null}
        <Date3 label="P50 finish" value={formatDay(completion.p50_date)} />
        <Date3 label="P85 finish" value={formatDay(completion.p85_date)} />
        <Date3 label="P95 finish" value={formatDay(completion.p95_date)} />
      </dl>
      {assumed ? null : <LeftOut remaining={remaining} open={open} counted={counted} />}
    </>
  );
}
