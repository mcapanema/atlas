import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "index.css"), "utf8");

/** The custom properties declared in the first `selector { … }` block of index.css. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]),
  );
}

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// One cobalt accent, then teal, amber, slate and violet: hues apart, not tints of one blue.
const PALETTE = {
  ":root": ["#2547d0", "#0f766e", "#b45309", "#64748b", "#7c3aed"],
  ".dark": ["#6f8cff", "#2dd4bf", "#f59e0b", "#94a3b8", "#a78bfa"],
};

describe.each([":root", ".dark"] as const)("chart tokens in %s", (selector) => {
  const t = tokens(selector);
  const series = [1, 2, 3, 4, 5].map((n) => t[`--chart-${n}`]);

  it.each([1, 2, 3, 4, 5])("--chart-%i stands 3:1 against the card", (n) => {
    expect(contrast(t[`--chart-${n}`], t["--card"])).toBeGreaterThanOrEqual(3);
  });

  it("paints each series in its own hue", () => {
    expect(series).toEqual(PALETTE[selector]);
  });
});
