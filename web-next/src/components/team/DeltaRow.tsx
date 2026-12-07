import type { Delta } from "@/lib/deltas";

const TONE = {
  better: "text-status-healthy",
  worse: "text-status-watch",
  neutral: "text-muted-foreground",
};

/** A figure's change vs the previous period, with its verdict also spelled out for screen readers. */
export function DeltaRow({ delta }: { delta: Delta }) {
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
