import type { Delta } from "@/lib/deltas";

const TONE = {
  better: "text-status-healthy",
  worse: "text-status-watch",
  neutral: "text-muted-foreground",
};

const VERDICT = { better: "better", worse: "worse", neutral: "neither better nor worse" };

/** A figure's change vs the previous period, with its verdict spelled out in words. */
export function DeltaRow({ delta }: { delta: Delta }) {
  const tone = delta.kind === "change" ? TONE[delta.tone] : "text-muted-foreground";
  const text = delta.kind === "none" ? "No earlier data to compare" : delta.text;
  // The verdict is a visible word so it isn't carried by colour alone; every change has one.
  const verdict = delta.kind === "change" ? ` · ${VERDICT[delta.tone]}` : "";
  return <p className={`text-xs font-medium ${tone}`}>{`${text}${verdict}`}</p>;
}
