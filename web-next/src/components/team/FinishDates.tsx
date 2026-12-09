import { formatDay } from "@/lib/dates";
import { NET_PACE_HELP, REMAINING_HELP, netPaceCaption, type NetPace } from "@/lib/meaning";
import { InfoButton } from "./InfoButton";

function Date3({
  label,
  help,
  value,
  note,
}: {
  label: string;
  help: string;
  value: string;
  note?: string | null;
}) {
  return (
    <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        <InfoButton label={label} help={[help]} />
      </dt>
      <dd className="font-mono text-xl font-medium tabular-nums">{value}</dd>
      {note ? <dd className="text-sm text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

export function FinishDates({
  remaining,
  completion,
  pace,
}: {
  remaining: number;
  completion: { p50_date: string; p85_date: string; p95_date: string };
  pace: NetPace | null;
}) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4">
      <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
        <dt className="flex items-center gap-1 text-xs text-muted-foreground">
          Remaining
          <InfoButton label="Remaining" help={[REMAINING_HELP]} />
        </dt>
        <dd className="font-mono text-xl font-medium tabular-nums">{remaining}</dd>
      </div>
      <Date3
        label="P50 finish"
        help="Half the simulations finished by this date."
        value={formatDay(completion.p50_date)}
      />
      <Date3
        label="P85 finish"
        help="85% of simulations finished by then. The date to commit to."
        value={formatDay(completion.p85_date)}
        note={pace ? "if nothing new arrives" : null}
      />
      {pace ? (
        <Date3
          label="At net pace"
          help={NET_PACE_HELP}
          value={pace.date}
          note={netPaceCaption(pace).replace(/^./, (c) => c.toUpperCase())}
        />
      ) : null}
      <Date3
        label="P95 finish"
        help="95% of simulations finished by then."
        value={formatDay(completion.p95_date)}
      />
    </dl>
  );
}
