/**
 * A figure with a trailing unit ("26 a week", "1.5 / week"): the number keeps the figure
 * face, the words take the text face, smaller and muted, so they read as a label, not code.
 */
export function FigureValue({ text }: { text: string }) {
  const match = /^([~−-]?[\d.,]+%?)(\s.+)$/.exec(text);
  if (!match) return text;
  return (
    <>
      {match[1]}
      <span className="font-sans text-sm font-normal text-muted-foreground">{match[2]}</span>
    </>
  );
}
