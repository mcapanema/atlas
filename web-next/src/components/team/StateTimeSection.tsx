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
import { ChartCard } from "./ChartCard";
import { StateBadge } from "./StateBadge";

const count = (ranged: boolean) =>
  ranged
    ? "At range end counts items in that state on the range's last day."
    : "In this state now counts items in that state today.";

const help = (ranged: boolean) =>
  `Working time that items completed in the period spent in each state, from start to done. The state with the most total time is the bottleneck, unless the top two are within 5 points. Wait marks the team's wait states; ${count(ranged)} In a project that spans teams, each team's states get their own rows.`;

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
      <TableCell variant="figure">{row.items}</TableCell>
      <TableCell variant="figure">{row.queue}</TableCell>
    </TableRow>
  );
}

/** Time in each workflow state over the page's period: the same query the diagram reads. */
export function StateTimeSection({
  data,
  order,
  window,
  ranged = false,
}: {
  data: StateTimes;
  order: string[];
  /** The period chip, e.g. "30d" or a custom range. */
  window: string;
  /** A custom range: the queue is counted at its end, not today. */
  ranged?: boolean;
}) {
  return (
    <ChartCard
      title="Time in state"
      window={window}
      help={[help(ranged)]}
      description="The diagram's states with their total time, and how many completed items each median rests on."
    >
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
                n
              </span>
              <span className="sr-only sm:not-sr-only">Items</span>
            </TableHead>
            <TableHead className="text-right">
              <span aria-hidden className="sm:hidden">
                {ranged ? "End" : "Now"}
              </span>
              <span className="sr-only sm:not-sr-only">
                {ranged ? "At range end" : "In this state now"}
              </span>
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
