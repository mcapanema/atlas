import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import type { Delta } from "@/lib/deltas";
import { tileId } from "@/lib/headline";
import { DeltaRow } from "./DeltaRow";
import { InfoButton } from "./InfoButton";

/**
 * One flow figure: label, value (or `figures`, e.g. a P50/P85 pair carrying its own changes),
 * optional change vs the previous period, meaning, trend.
 */
export function StatTile({
  label,
  help,
  value,
  figures,
  delta,
  meaning,
  trend,
}: {
  label: string;
  help: string[];
  value?: ReactNode;
  figures?: ReactNode;
  delta?: Delta;
  meaning: string;
  trend?: ReactNode;
}) {
  return (
    // The id is the headline's link target; scroll-mt clears the sticky section nav.
    <article aria-label={label} id={tileId(label)} className="scroll-mt-16">
      <Card size="sm">
        <CardContent className="flex flex-col gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            {label}
            <InfoButton label={label} help={help} />
          </div>
          {figures ?? <span className="figure-lg">{value}</span>}
          {delta && <DeltaRow delta={delta} />}
          <p className="text-xs text-pretty text-muted-foreground">{meaning}</p>
          {trend}
        </CardContent>
      </Card>
    </article>
  );
}
