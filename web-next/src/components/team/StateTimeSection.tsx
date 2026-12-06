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

/** The diagram's bottleneck over the selected period, and its share of in-progress time. */
export interface PeriodBottleneck {
  state: string;
  share: number;
}

function Row({ row, bottleneck, order }: { row: StateTime; bottleneck: boolean; order: string[] }) {
  return (
    <TableRow>
      <TableCell variant="wrap">
        <span className="flex flex-wrap items-center gap-2">
          <StateBadge state={row.state} order={order} />
          {bottleneck ? <Badge>90-day bottleneck</Badge> : null}
          {row.wait_state ? <Badge variant="outline">wait</Badge> : null}
        </span>
      </TableCell>
      <TableCell variant="figure">{formatShare(row.share)}</TableCell>
      <TableCell variant="figure">{formatSeconds(row.total_seconds)}</TableCell>
      <TableCell variant="figure">{formatSeconds(row.median_seconds)}</TableCell>
      <TableCell variant="figure">{row.queue}</TableCell>
    </TableRow>
  );
}

/**
 * Time in each workflow state, with the computed bottleneck named in words.
 * `period` is the diagram's bottleneck over the selected period: named under
 * the description when it isn't this table's 90-day one.
 */
export function StateTimeSection({
  data,
  order,
  period = null,
}: {
  data: StateTimes;
  order: string[];
  period?: PeriodBottleneck | null;
}) {
  return (
    <ChartCard
      title="Time in state"
      help={[HELP]}
      description={`Where work spent its time over the last ${CHART_WINDOW_DAYS} days, whatever period is selected above.`}
    >
      {period && period.state !== data.bottleneck ? (
        <p className="text-sm text-muted-foreground">
          In the selected period, {period.state} holds the most in-progress time (
          {formatShare(period.share)}).
        </p>
      ) : null}
      {data.bottleneck === null ? (
        <p className="text-sm text-muted-foreground">{noBottleneck(data)}</p>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>State</TableHead>
            <TableHead className="text-right">Share</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Median</TableHead>
            <TableHead className="text-right">In this state now</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.states.map((row) => (
            <Row
              key={`${row.team ?? ""}\u0000${row.state}`}
              row={row}
              bottleneck={row.state === data.bottleneck && row.team === data.bottleneck_team}
              order={order}
            />
          ))}
        </TableBody>
      </Table>
    </ChartCard>
  );
}
