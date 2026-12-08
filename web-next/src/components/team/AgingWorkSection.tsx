import { useState } from "react";
import { Link } from "react-router-dom";

import type { AgingItem, AgingWip } from "@/api/metrics";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatSeconds } from "@/lib/duration";
import { BandWord } from "./BandWord";
import { ChartCard } from "./ChartCard";
import { StateBadge } from "./StateBadge";

/** "the last day" / "the last 90 days": the aging history window, in prose. */
const lastDays = (days: number) => (days === 1 ? "the last day" : `the last ${days} days`);

function help(data: AgingWip): string[] {
  const { percentile: p, history_days: days } = data;
  const median = `An item is flagged past P50 when it has been in progress longer than half the items completed in ${lastDays(days)} took`;
  const team = p === 50 ? "" : `, and past P${p} when longer than ${p}% of them`;
  return [
    `Items currently in progress, oldest first. ${median}${team} (the team's aging percentile and history, set in Metric rules).`,
    "Blocked marks an item whose blocked label, state, relation or event is still open. Bug marks an item the team's type rules classify as a bug. An item shows its title and state only: ageing is about the work, not who holds it.",
  ];
}

/** With nothing flagged there is nothing to lead with, so show this many of the oldest. */
const OLDEST_SHOWN = 5;

/** One flag per row, in words: past the team percentile wins over past the median. */
function flag(item: AgingItem, percentile: number): string | null {
  if (item.over_percentile) return `Past P${percentile}`;
  return item.over_median ? "Past P50" : null;
}

function Row({ item, data, order }: { item: AgingItem; data: AgingWip; order: string[] }) {
  const past = flag(item, data.percentile);
  return (
    <TableRow>
      <TableCell variant="wrap">
        <Link
          to={`/work-items/${item.work_item_id}`}
          title={item.title}
          className="line-clamp-2 underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
        >
          {item.title}
        </Link>
      </TableCell>
      <TableCell>
        <span className="flex flex-wrap items-center gap-2">
          <StateBadge state={item.state} order={order} />
          {item.blocked ? <BandWord tone="breach">Blocked</BandWord> : null}
          {item.type === "bug" ? <span className="text-xs text-muted-foreground">Bug</span> : null}
        </span>
      </TableCell>
      <TableCell variant="figure">{formatSeconds(item.age_seconds)}</TableCell>
      <TableCell>
        {past ? <BandWord tone={item.over_percentile ? "breach" : "watch"}>{past}</BandWord> : null}
      </TableCell>
    </TableRow>
  );
}

/** Items in progress, oldest first. No assignee column: aging is about the work, not a person. */
export function AgingWorkSection({ data, order }: { data: AgingWip; order: string[] }) {
  const [all, setAll] = useState(false);
  const flagged = data.items.filter((i) => flag(i, data.percentile) !== null);
  const initial = flagged.length > 0 ? flagged : data.items.slice(0, OLDEST_SHOWN);
  const rows = all ? data.items : initial;
  return (
    <ChartCard
      title="In progress now"
      window="Now"
      help={help(data)}
      description={`Started and not yet finished, as of today. Flags compare each item's age with cycle times of ${lastDays(data.history_days)}.`}
    >
      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>State</TableHead>
            <TableHead className="text-right">Age</TableHead>
            <TableHead>Flag</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((item) => (
            <Row key={item.work_item_id} item={item} data={data} order={order} />
          ))}
        </TableBody>
      </Table>
      {initial.length < data.items.length ? (
        <div>
          <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
            {all
              ? flagged.length > 0
                ? "Show flagged only"
                : `Show ${OLDEST_SHOWN} oldest`
              : `Show all ${data.items.length}`}
          </Button>
        </div>
      ) : null}
    </ChartCard>
  );
}
