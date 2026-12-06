import { DefaultZIndexes, Rectangle, ZIndexLayer } from "recharts";

/**
 * A ComposedChart's hover cursor is a line; bars want the whole band shaded, as a
 * BarChart does. Recharts clones this with the line's points and the plot's box,
 * and draws it on the line's layer, so it moves itself down to the band's, under the bars.
 */
export function BandCursor({
  count,
  points,
  top,
  width,
  height,
  className,
}: {
  count: number;
  points?: readonly { x: number }[];
  top?: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  const x = points?.[0]?.x;
  if (x == null || !width || !count) return null;
  const band = width / count;
  return (
    <ZIndexLayer zIndex={DefaultZIndexes.cursorRectangle}>
      <Rectangle x={x - band / 2} y={top} width={band} height={height} className={className} />
    </ZIndexLayer>
  );
}
