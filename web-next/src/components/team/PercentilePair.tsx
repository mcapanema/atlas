import type { Delta } from "@/lib/deltas";
import { FigureValue } from "./FigureValue";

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
const SWATCH = { P50: "bg-chart-1", P85: "bg-chart-2" } as Record<string, string>;

/** "↓ 36%" from "↓ 36% vs previous 30 days": the section heading names the period once. */
function short(delta: Delta) {
  if (delta.kind === "none") return { text: "", tone: "text-muted-foreground", verdict: "" };
  if (delta.kind === "same")
    return { text: "About the same", tone: "text-muted-foreground", verdict: "" };
  const verdict = delta.tone === "neutral" ? "" : ` · ${delta.tone}`;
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
      <span className="figure-lg">
        <FigureValue text={p.value} />
      </span>
      {d && <span className={`text-xs font-medium ${d.tone}`}>{`${d.text}${d.verdict}`}</span>}
    </div>
  );
}

const toneOf = (p: Percentile) => (p.delta?.kind === "change" ? p.delta.tone : null);

/**
 * One reading when the typical item and the slow tail moved in opposite directions:
 * "↑52% worse" beside "↓54% better" in two colours otherwise leaves the reader to add them up.
 * Every pair is a duration, so worse is slower.
 */
function mixedReading([p50, p85]: [Percentile, Percentile]): string | null {
  const [a, b] = [toneOf(p50), toneOf(p85)];
  if (a === "better" && b === "worse")
    return "Mixed: typical items got faster, the slowest slower.";
  if (a === "worse" && b === "better")
    return "Mixed: typical items got slower, the slowest faster.";
  return null;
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
  const mixed = mixedReading(pair);
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-2 gap-3">
        <Figure p={pair[0]} swatch={swatch} />
        <Figure p={pair[1]} swatch={swatch} />
      </div>
      {none && <p className="text-xs text-muted-foreground">No earlier data to compare</p>}
      {mixed && <p className="text-xs text-pretty text-muted-foreground">{mixed}</p>}
    </div>
  );
}
