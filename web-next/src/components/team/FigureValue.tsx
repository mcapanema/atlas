/** A number (signed, decimal, percent or clock) or a run of anything else. */
const RUN = /[~−+-]?\d[\d.,:]*%?|\D+/g;

/**
 * A figure in the figure face with its words in the text face (DESIGN.md, the
 * Units-Are-Words Rule): "26 a week" mutes its trailing phrase, smaller, so it reads as a
 * label; the letters inside a duration or a date ("2d 23h", "17 Dec 2026") keep the figure's
 * size and ink, only the face changes, so a figure never reads as code.
 */
export function FigureValue({ text }: { text: string }) {
  const runs = text.match(RUN) ?? [];
  if (runs.length < 2) return text;
  const trailing = runs.length === 2 && /\d/.test(runs[0]) && /^\s/.test(runs[1]);
  return runs.map((run, i) =>
    /\d/.test(run) ? (
      run
    ) : (
      <span
        key={i}
        className={trailing ? "font-sans text-sm font-normal text-muted-foreground" : "font-sans"}
      >
        {run}
      </span>
    ),
  );
}
