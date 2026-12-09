import type { ReactNode } from "react";

export type Tone = "healthy" | "watch" | "breach";

// Status colour is text on the card surface only (never muted/secondary: AA).
const TEXT: Record<Tone, string> = {
  healthy: "text-status-healthy",
  watch: "text-status-watch",
  breach: "text-status-breach",
};

const FILL: Record<Tone, string> = {
  healthy: "fill-status-healthy",
  watch: "fill-status-watch",
  breach: "fill-status-breach",
};

/** A band as its word, tinted: the word carries the meaning, the tint backs it up. */
export function BandWord({
  tone,
  size = "text-xs",
  children,
}: {
  tone: Tone;
  /** `text-lg` inside the headline. */
  size?: "text-xs" | "text-lg";
  children: ReactNode;
}) {
  return <span className={`${size} font-medium ${TEXT[tone]}`}>{children}</span>;
}

/** A 0–100 bar drawn as SVG (no inline style, no arbitrary width). */
export function ScoreBar({ score, tone }: { score: number; tone: Tone }) {
  const width = Math.min(100, Math.max(0, score));
  return (
    <svg aria-hidden="true" viewBox="0 0 100 4" preserveAspectRatio="none" className="h-1.5 w-full">
      <rect width="100" height="4" className="fill-muted" />
      <rect width={width} height="4" className={FILL[tone]} />
    </svg>
  );
}
