import { Link } from "react-router-dom";

import type { BugMetrics, FixStats, PriorityFix } from "@/api/metrics";
import { BarSeries } from "@/components/charts/BarSeries";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { bugRows, windowDomain } from "@/lib/chartData";
import { formatDay } from "@/lib/dates";
import { compareToPrevious, type Delta } from "@/lib/deltas";
import { formatSeconds } from "@/lib/duration";
import { sampleNoteText, showsFloorNote } from "@/lib/sampleNote";
import { firstSentence } from "@/lib/firstSentence";
import { Card, CardContent } from "@/components/ui/card";
import { ChartCard, ChartGroup } from "./ChartCard";
import { DeltaRow } from "./DeltaRow";
import type { Help } from "./InfoButton";

const PRIORITY: Record<PriorityFix["priority"], string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "No priority",
};

const SECTION_HELP =
  "Bugs are items the team's type rules (Metric rules) classify as bugs. A bug counts as created on its creation date, even when its label was added later, and a bug canceled before completion counts nowhere. One bug can count in both chart series. The numbers are a lower bound when bugs miss their label.";

const PER_ITEM_HELP =
  "New bugs ÷ items completed that are not bugs. Bugs are left out of the denominator, so a bug sprint does not lower it. 0.25 means about 1 new bug for every 4 non-bug items completed. Compare it with this team's earlier periods, not with other teams. It shows inflow, not cause.";
/** Each figure above the charts, defined by name in the Bugs popover. */
function figureHelp(phrase: string): Help[] {
  return [
    ["New bugs per non-bug item", PER_ITEM_HELP],
    ["Bugs created", `Bugs created ${phrase}, by creation date: the inflow.`],
    [
      "Bugs fixed",
      `Bugs completed ${phrase}: the outflow. The same count as the Fixed column of All bugs.`,
    ],
  ];
}

const FIX_HELP =
  "Lead time of the bugs completed in the window, from arrival to done, in working days on the team calendar (set in Metric rules). Rows group bugs by their current priority in its tracker; All bugs also counts bugs whose priority is unknown.";

function Figure({
  label,
  value,
  detail,
  floor,
  delta,
}: {
  label: string;
  value: string;
  detail: string;
  floor: string | null;
  delta?: Delta;
}) {
  return (
    <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
      {/* Defined in the Bugs popover, not by an icon per figure. */}
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex flex-col gap-1">
        <span className="figure">{value}</span>
        {delta && <DeltaRow delta={delta} />}
        <span className="text-xs text-muted-foreground">{detail}</span>
        {floor ? <span className="text-xs text-muted-foreground">{floor}</span> : null}
      </dd>
    </div>
  );
}

const floorNote = (sample: number, min: number, noun: string) =>
  showsFloorNote(sample, min) ? sampleNoteText(sample, min, noun) : null;

function Ratios({
  data,
  previous,
  days,
}: {
  data: BugMetrics;
  previous?: BugMetrics;
  days: number;
}) {
  // Fewer new bugs is better; no change row unless the previous period was measured.
  const before = previous?.state === "ok" ? previous : undefined;
  const change = (now: number | null, then: number | null | undefined) =>
    before && now !== null ? compareToPrevious(now, then ?? null, "lower", days) : undefined;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4">
      <Figure
        label="New bugs per non-bug item"
        value={data.per_item === null ? "—" : data.per_item.toFixed(2)}
        detail={`${data.created} bugs / ${data.non_bug_completed} non-bug items`}
        floor={floorNote(data.non_bug_completed, data.min_sample, "non-bug items")}
        delta={change(data.per_item, before?.per_item)}
      />
      <Figure
        label="Bugs created"
        value={String(data.created)}
        detail="created in this period"
        floor={null}
        delta={change(data.created, before?.created)}
      />
      <Figure
        label="Bugs fixed"
        value={String(data.completed)}
        detail="fixed in this period"
        floor={null}
      />
    </dl>
  );
}

const seconds = (s: number | null) => (s === null ? "—" : formatSeconds(s));

function FixRow({ label, stats, min }: { label: string; stats: FixStats; min: number }) {
  const floor = floorNote(stats.fixed, min, "fixed bugs");
  return (
    <TableRow>
      <TableCell>{label}</TableCell>
      <TableCell variant="figure">
        {seconds(stats.median_seconds)}
        {floor ? (
          <span className="block font-sans text-xs text-muted-foreground">{floor}</span>
        ) : null}
      </TableCell>
      <TableCell variant="figure">{stats.fixed}</TableCell>
      <TableCell variant="figure" className="hidden sm:table-cell">
        {stats.open}
      </TableCell>
      <TableCell variant="figure" className="hidden sm:table-cell">
        {seconds(stats.oldest_open_seconds)}
      </TableCell>
    </TableRow>
  );
}

function FixTable({ data }: { data: BugMetrics }) {
  return (
    <ChartCard level={4} title="Bug lead time by priority" help={[FIX_HELP]}>
      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Priority</TableHead>
            <TableHead className="text-right">Median</TableHead>
            <TableHead className="text-right">Fixed</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Open</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Oldest open</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <FixRow label="All bugs" stats={data.all_bugs} min={data.min_sample} />
          {data.priorities.map((p) => (
            <FixRow key={p.priority} label={PRIORITY[p.priority]} stats={p} min={data.min_sample} />
          ))}
        </TableBody>
      </Table>
      {data.unknown_priority > 0 ? (
        <p className="text-xs text-muted-foreground">
          Priority unknown for {data.unknown_priority} bugs (not synced yet, or not sent by the
          source).
        </p>
      ) : null}
    </ChartCard>
  );
}

function Setup({ data, teamId }: { data: BugMetrics; teamId: string }) {
  const message =
    data.state === "no_mapping"
      ? "No label counts as a bug for this team."
      : `No bug found up to the end of this period for the label(s) ${data.bug_labels.join(", ")}. If the team marks bugs with another label, map it in Metric rules.`;
  return (
    <Alert>
      <AlertTitle>{message}</AlertTitle>
      <AlertDescription>
        <Link to={`/metric-rules?team=${teamId}`} className="link">
          Map a bug label in Metric rules
        </Link>
      </AlertDescription>
    </Alert>
  );
}

/** The Bugs section (ADR-0030): ratios, created against completed, and lead time by priority. */
export function BugsSection({
  data,
  teamId,
  windowText,
  phrase,
  typeFiltered,
  previous,
  days,
}: {
  data: BugMetrics;
  teamId: string;
  windowText: string;
  phrase: string;
  typeFiltered: boolean;
  /** The previous period's bugs; loading or failing only drops the change rows. */
  previous?: BugMetrics;
  days: number;
}) {
  const asOf = data.data_as_of ? ` Data as of ${formatDay(data.data_as_of)}.` : "";
  return (
    <ChartGroup
      level={3}
      title="Bugs"
      window={windowText}
      help={[SECTION_HELP + asOf, ...figureHelp(phrase)]}
      description={firstSentence(SECTION_HELP)}
    >
      {data.state !== "ok" ? (
        <Setup data={data} teamId={teamId} />
      ) : (
        <>
          <Card>
            <CardContent>
              <Ratios data={data} previous={previous} days={days} />
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              level={4}
              title="Created vs fixed"
              help={["Bugs created and bugs fixed in each bucket of the period."]}
            >
              {data.buckets.length > 1 ? (
                <BarSeries
                  label="Bugs created and fixed"
                  data={bugRows(data.buckets, data.bucket_days)}
                  bar={{ key: "completed", label: "Fixed", token: 1 }}
                  line={{ key: "created", label: "Created", token: 2 }}
                  domain={windowDomain(data.window_start, data.window_end)}
                  yTitle="Items"
                  legend
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  One bucket in this window, so there is no trend to draw.
                </p>
              )}
              {data.bug_labels.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {data.bug_labels.length === 1 ? "Bug label: " : "Bug labels: "}
                  {data.bug_labels.map((l) => `“${l}”`).join(", ")}
                </p>
              ) : null}
              {typeFiltered ? (
                <p className="text-xs text-muted-foreground">
                  The type filter does not apply to this section.
                </p>
              ) : null}
            </ChartCard>
            <FixTable data={data} />
          </div>
        </>
      )}
    </ChartGroup>
  );
}
