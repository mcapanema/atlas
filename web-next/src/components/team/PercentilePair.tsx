import type { Delta } from "@/lib/deltas";

const TONE = {
  better: "text-status-healthy",
  worse: "text-status-watch",
  neutral: "text-muted-foreground",
};

export interface Percentile {
  /** "P50" or "P85". */
  name: string;
  /** Formatted figure, or "—". */
  value: string;
  delta?: Delta;
}

// Static class names, so Tailwind sees them; the same tokens as the two-line sparkline.
const SWATCH = { P50: "bg-chart-1", P85: "bg-chart-3" } as Record<string, string>;

/** "↓ 36%" from "↓ 36% vs previous 30 days": the section heading names the period once. */
function short(delta: Delta) {
  if (delta.kind === "none") return { text: "", tone: "text-muted-foreground", verdict: "" };
  if (delta.kind === "same")
    return { text: "About the same", tone: "text-muted-foreground", verdict: "" };
  const verdict = delta.tone === "neutral" ? "" : ` (${delta.tone})`;
  return { text: delta.text.split(" vs ")[0], tone: TONE[delta.tone], verdict };
}

function Figure({ p, swatch }: { p: Percentile; swatch: boolean }) {
  const d = p.delta && p.delta.kind !== "none" ? short(p.delta) : null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {swatch && <span aria-hidden className={`size-2 rounded-xs ${SWATCH[p.name]}`} />}
        {p.name}
      </span>
      <span className="font-mono text-2xl font-semibold tabular-nums">{p.value}</span>
      {d && (
        <span className={`text-xs font-medium ${d.tone}`}>
          {d.text}
          {d.verdict && <span className="sr-only">{d.verdict}</span>}
        </span>
      )}
    </div>
  );
}

/**
 * P50 and P85 side by side at the same size, each with its own change vs the previous period.
 * `swatch` keys them to a two-line sparkline below.
 */
export function PercentilePair({
  pair,
  swatch,
}: {
  pair: [Percentile, Percentile];
  swatch: boolean;
}) {
  // A previous period with nothing to compare reads once, under both.
  const none = pair.every((p) => p.delta?.kind === "none");
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-2 gap-3">
        <Figure p={pair[0]} swatch={swatch} />
        <Figure p={pair[1]} swatch={swatch} />
      </div>
      {none && <p className="text-xs text-muted-foreground">No earlier data to compare</p>}
    </div>
  );
}
