import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { formatDay } from "@/lib/dates";
import { NET_PACE_HELP, REMAINING_HELP, netPaceCaption, type NetPace } from "@/lib/meaning";
import { FigureValue } from "./FigureValue";
import type { Help } from "./InfoButton";

/** Each figure's definition, named, for the forecast card's one info popover. */
// eslint-disable-next-line react-refresh/only-export-components -- static help text the card shows beside these figures; it holds no state a hot reload could lose
export const FINISH_HELP: readonly Help[] = [
  ["Remaining", REMAINING_HELP],
  ["P50 finish", "Half the simulations finished by this date."],
  [
    "P85 finish",
    "85% of simulations finished by then. The date to commit to, unless work keeps arriving: then plan on the net-pace month.",
  ],
  ["P95 finish", "95% of simulations finished by then."],
  ["At net pace", NET_PACE_HELP],
];

/**
 * Why Remaining is smaller than the open work the CFD shows: the remaining rules
 * leave some open states out (Backlog, say). Null when nothing is left out.
 */
function leftOut(remaining: number, open: number | undefined): ReactNode {
  if (open === undefined || open <= remaining) return null;
  return (
    <>
      of {open} open; {open - remaining} left out by{" "}
      <Link to="/metric-rules" className="link">
        Metric rules
      </Link>
    </>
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
}: {
  remaining: number;
  /** Open items today, every open state: the CFD's To do plus In progress. */
  open?: number;
  completion: { p50_date: string; p85_date: string; p95_date: string };
  pace: NetPace | null;
  /** The real backlog, when a what-if replaced it: the figure is then marked as assumed. */
  actual?: number;
}) {
  const assumed = actual !== undefined;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4">
      <Date3
        label={assumed ? "Remaining (assumed)" : "Remaining"}
        value={String(remaining)}
        note={assumed ? `Actual: ${actual}` : leftOut(remaining, open)}
      />
      <Date3 label="P50 finish" value={formatDay(completion.p50_date)} />
      <Date3
        label="P85 finish"
        value={formatDay(completion.p85_date)}
        note={pace ? "if nothing new arrives" : null}
      />
      <Date3 label="P95 finish" value={formatDay(completion.p95_date)} />
      {/* After the percentiles: a different method, so it does not sit inside their sequence. */}
      {pace ? (
        <Date3
          label="At net pace"
          value={pace.date}
          note={netPaceCaption(pace).replace(/^./, (c) => c.toUpperCase())}
        />
      ) : null}
    </dl>
  );
}
