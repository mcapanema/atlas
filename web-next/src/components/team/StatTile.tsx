import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import type { Delta } from "@/lib/deltas";
import { tileId } from "@/lib/headline";
import { DeltaRow } from "./DeltaRow";
import { FigureValue } from "./FigureValue";

/**
 * One flow figure: label, value (or `figures`, e.g. a P50/P85 pair carrying its own changes),
 * optional change vs the previous period, meaning, trend.
 */
export function StatTile({
  label,
  value,
  figures,
  delta,
  meaning,
  trend,
}: {
  label: string;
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
          {/* Defined in its question's one popover, not by an icon per tile. */}
          <div className="text-sm text-muted-foreground">{label}</div>
          {figures ?? (
            <span className="figure-lg">
              {typeof value === "string" ? <FigureValue text={value} /> : value}
            </span>
          )}
          {delta && <DeltaRow delta={delta} />}
          <p className="text-xs text-pretty text-muted-foreground">{meaning}</p>
          {trend}
        </CardContent>
      </Card>
    </article>
  );
}
