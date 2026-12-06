import type { ReactNode } from "react";

import { Card, CardContent } from "@/components/ui/card";
import type { Delta } from "@/lib/deltas";
import { HelpLabel } from "./HelpLabel";

const TONE = {
  better: "text-status-healthy",
  worse: "text-status-watch",
  neutral: "text-muted-foreground",
};

function DeltaRow({ delta }: { delta: Delta }) {
  const tone = delta.kind === "change" ? TONE[delta.tone] : "text-muted-foreground";
  const text = delta.kind === "none" ? "No earlier data to compare" : delta.text;
  // The verdict is also spelled out so it isn't carried by colour alone.
  const verdict = delta.kind === "change" && delta.tone !== "neutral" ? ` (${delta.tone})` : "";
  return (
    <p className={`text-xs font-medium ${tone}`}>
      {text}
      {verdict && <span className="sr-only">{verdict}</span>}
    </p>
  );
}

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
    <article aria-label={label}>
      <Card size="sm">
        <CardContent className="flex flex-col gap-2">
          <div className="text-sm text-muted-foreground">
            <HelpLabel label={label} help={help} />
          </div>
          {figures ?? (
            <span className="font-mono text-3xl font-semibold tabular-nums">{value}</span>
          )}
          {delta && <DeltaRow delta={delta} />}
          <p className="text-xs text-pretty text-muted-foreground">{meaning}</p>
          {trend}
        </CardContent>
      </Card>
    </article>
  );
}
