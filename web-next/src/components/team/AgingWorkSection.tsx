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

function Marks({ item }: { item: AgingItem }) {
  return (
    <>
      {item.blocked ? <BandWord tone="breach">Blocked</BandWord> : null}
      {item.type === "bug" ? <span className="text-xs text-muted-foreground">Bug</span> : null}
    </>
  );
}

function Row({ item, data, order }: { item: AgingItem; data: AgingWip; order: string[] }) {
  const past = flag(item, data.percentile);
  // Half of all items pass P50 by definition: a quiet word, the tone kept for the team percentile.
  const flagWord = !past ? null : item.over_percentile ? (
    <BandWord tone="breach">{past}</BandWord>
  ) : (
    <span className="text-xs text-muted-foreground">{past}</span>
  );
  return (
    <TableRow>
      <TableCell variant="wrap">
        <Link
          to={`/work-items/${item.work_item_id}`}
          title={item.title}
          className="link line-clamp-2"
        >
          {item.title}
        </Link>
        {/* On a phone the State, Age and Flag columns fold into this line. */}
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:hidden">
          <StateBadge state={item.state} order={order} />
          <Marks item={item} />
          <span>
            <span className="sr-only">Age </span>
            {formatSeconds(item.age_seconds)}
          </span>
          {flagWord}
        </span>
      </TableCell>
      <TableCell className="max-sm:hidden">
        <span className="flex flex-wrap items-center gap-2">
          <StateBadge state={item.state} order={order} />
          <Marks item={item} />
        </span>
      </TableCell>
      <TableCell variant="figure" className="max-sm:hidden">
        {formatSeconds(item.age_seconds)}
      </TableCell>
      <TableCell className="max-sm:hidden">{flagWord}</TableCell>
    </TableRow>
  );
}

/** Items in progress, oldest first. No assignee column: aging is about the work, not a person. */
export function AgingWorkSection({ data, order }: { data: AgingWip; order: string[] }) {
  const [all, setAll] = useState(false);
  // Up front: past the team percentile, or blocked. Past P50 alone is half of all items by
  // definition, so it stays a quiet word in the full list.
  const flagged = data.items.filter((i) => i.over_percentile || i.blocked);
  const first = flagged.length > 0 ? flagged : data.items.slice(0, OLDEST_SHOWN);
  // A toggle that reveals one row costs more than the row: show it.
  const initial = data.items.length - first.length <= 1 ? data.items : first;
  const rows = all ? data.items : initial;
  return (
    <ChartCard
      title="In progress now"
      help={help(data)}
      description={`Started and not yet finished, as of today. Flags compare each item's age with cycle times of ${lastDays(data.history_days)}.`}
    >
      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="max-sm:hidden">State</TableHead>
            <TableHead className="text-right max-sm:hidden">Age</TableHead>
            <TableHead className="max-sm:hidden">Flag</TableHead>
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
          <Button variant="outline" aria-expanded={all} onClick={() => setAll(!all)}>
            {all
              ? flagged.length > 0
                ? `Show only past P${data.percentile} or blocked`
                : `Show ${OLDEST_SHOWN} oldest`
              : `Show all ${data.items.length}`}
          </Button>
        </div>
      ) : null}
    </ChartCard>
  );
}
