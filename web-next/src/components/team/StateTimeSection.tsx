import type { StateTime, StateTimes } from "@/api/metrics";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatSeconds } from "@/lib/duration";
import { sampleNoteText, showsFloorNote } from "@/lib/sampleNote";
import { CHART_WINDOW_DAYS } from "@/lib/windows";
import { ChartCard } from "./ChartCard";
import { StateBadge } from "./StateBadge";

const HELP =
  "Working time that items completed in the last 90 days spent in each state, from start to done. The state with the most total time is the bottleneck. Wait marks the team's wait states; In this state now counts items in that state today. In a project that spans teams, each team's states get their own rows.";

/** "<1%" for a share that rounds to zero but isn't: a few days still count. */
function formatShare(share: number): string {
  return share > 0 && share < 0.005 ? "<1%" : `${Math.round(share * 100)}%`;
}

/** Why there is no bottleneck: too few items measured, or none held time in a state. */
function noBottleneck(data: StateTimes): string {
  return data.measured < data.min_sample
    ? `No bottleneck yet: ${data.measured} of ${data.min_sample} completed items measured.`
    : "No bottleneck yet: no in-cycle time measured.";
}

/** The diagram's bottleneck over the selected period. */
export interface PeriodBottleneck {
  state: string;
}

function Row({ row, order, min }: { row: StateTime; order: string[]; min: number }) {
  return (
    <TableRow>
      <TableCell variant="wrap">
        <span className="flex flex-wrap items-center gap-2">
          <StateBadge state={row.state} order={order} />
          {row.wait_state ? <Badge variant="outline">wait</Badge> : null}
        </span>
      </TableCell>
      <TableCell variant="figure">{formatShare(row.share)}</TableCell>
      <TableCell variant="figure" className="hidden sm:table-cell">
        {formatSeconds(row.total_seconds)}
      </TableCell>
      <TableCell variant="figure">
        {formatSeconds(row.median_seconds)}
        {showsFloorNote(row.items, min) ? (
          <span className="block font-sans text-xs font-normal max-sm:whitespace-normal text-muted-foreground">
            {sampleNoteText(row.items, min, "items")}
          </span>
        ) : null}
      </TableCell>
      <TableCell variant="figure">{row.queue}</TableCell>
    </TableRow>
  );
}

/**
 * Time in each workflow state. `period` is the diagram's bottleneck over the selected period;
 * the 90-day leader is a plain note when it isn't that one (the diagram carries the one badge).
 */
export function StateTimeSection({
  data,
  order,
  period = null,
  split = null,
}: {
  data: StateTimes;
  order: string[];
  period?: PeriodBottleneck | null;
  /** The two states sharing the period's in-progress time when none leads. */
  split?: [string, string] | null;
}) {
  const leader = data.states.find(
    (r) => r.state === data.bottleneck && r.team === data.bottleneck_team,
  );
  return (
    <ChartCard
      title="Time in state"
      window={`${CHART_WINDOW_DAYS}d`}
      help={[HELP]}
      description={`Where work spent its time over the last ${CHART_WINDOW_DAYS} days.`}
    >
      {leader && leader.state !== period?.state && !split?.includes(leader.state) ? (
        <p className="text-sm text-muted-foreground">
          Over the last {CHART_WINDOW_DAYS} days, {leader.state} holds the most time (
          {formatShare(leader.share)}).
        </p>
      ) : null}
      {data.bottleneck === null ? (
        <p className="text-sm text-muted-foreground">{noBottleneck(data)}</p>
      ) : null}
      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>State</TableHead>
            <TableHead className="text-right">Share</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Total</TableHead>
            <TableHead className="text-right">Median</TableHead>
            <TableHead className="text-right">
              <span aria-hidden className="sm:hidden">
                Now
              </span>
              <span className="sr-only sm:not-sr-only">In this state now</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.states.map((row) => (
            <Row
              key={`${row.team ?? ""}\u0000${row.state}`}
              row={row}
              order={order}
              min={data.min_sample}
            />
          ))}
        </TableBody>
      </Table>
    </ChartCard>
  );
}
