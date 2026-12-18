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
import { Card, CardContent } from "@/components/ui/card";
import { ChartGroup } from "./ChartCard";
import { StateBadge } from "./StateBadge";

const HELP =
  "Working time that items completed in the period spent in each state, from start to done. The state with the most total time is the bottleneck, unless the top two are within 5 points. Wait marks the team's wait states. In a project that spans teams, each team's states get their own rows.";

/** Rows in workflow order, as the diagram draws them; unlisted states keep their place at the end. */
function inWorkflowOrder(rows: StateTime[], order: string[]): StateTime[] {
  const rank = (state: string) => {
    const i = order.indexOf(state);
    return i === -1 ? order.length : i;
  };
  return [...rows].sort((a, b) => rank(a.state) - rank(b.state));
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
      <TableCell variant="figure">{formatSeconds(row.total_seconds)}</TableCell>
      <TableCell variant="figure">
        {formatSeconds(row.median_seconds)}
        {showsFloorNote(row.items, min) ? (
          <span className="block font-sans text-xs font-normal max-sm:whitespace-normal text-muted-foreground">
            {sampleNoteText(row.items, min, "items")}
          </span>
        ) : null}
      </TableCell>
      <TableCell variant="figure">{row.items}</TableCell>
    </TableRow>
  );
}

/** Time in each workflow state over the page's period: the same query the diagram reads. */
export function StateTimeSection({
  data,
  order,
  window,
}: {
  data: StateTimes;
  order: string[];
  /** The period chip, e.g. "30d" or a custom range. */
  window: string;
}) {
  return (
    <ChartGroup
      level={3}
      title="Time in state"
      window={window}
      help={[HELP]}
      description="The diagram's states with their total time and typical time, and how many completed items each median rests on."
    >
      <Card>
        <CardContent className="flex flex-col gap-3">
          {data.bottleneck === null ? (
            <p className="text-sm text-muted-foreground">{noBottleneck(data)}</p>
          ) : null}
          <Table compact>
            <TableHeader>
              <TableRow>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Median</TableHead>
                <TableHead className="text-right">Items</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inWorkflowOrder(data.states, order).map((row) => (
                <Row
                  key={`${row.team ?? ""}\u0000${row.state}`}
                  row={row}
                  order={order}
                  min={data.min_sample}
                />
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </ChartGroup>
  );
}
