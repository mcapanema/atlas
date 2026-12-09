import { Bar, Cell, ComposedChart, Line } from "recharts";

import { ChartLegend, ChartLegendContent } from "@/components/ui/chart";
import type { XDomain } from "@/lib/chartData";
import { Frame } from "./frame";
import { bandAxes, colorOf, configOf, dayLabel, unitTooltip, type Series } from "./parts";
import { useChangeMotion } from "./motion";

/**
 * One band per bucket (rows carry `label` and `t`), optionally with one line
 * over the bars (bugs created against completed). The line has point markers,
 * so the two marks differ in form, not only colour. The bands are the window's
 * buckets, so `domain` still names the window the chart covers.
 */
export function BarSeries({
  label,
  data,
  bar,
  line,
  domain,
  yTitle,
  legend = false,
}: {
  label: string;
  data: object[];
  bar: Series;
  line?: Series;
  domain: XDomain;
  yTitle: string;
  legend?: boolean;
}) {
  const motion = useChangeMotion();
  const series = line ? [bar, line] : [bar];
  const chart = (
    <Frame label={label} config={configOf(series)} xKind="category" domain={domain}>
      <ComposedChart
        data={data}
        barCategoryGap="20%"
        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
      >
        {bandAxes(yTitle)}
        {unitTooltip(series, "item", dayLabel, { bands: data.length })}
        {legend ? <ChartLegend content={<ChartLegendContent />} /> : null}
        <Bar dataKey={bar.key} fill={colorOf(bar.key)} radius={[4, 4, 0, 0]} {...motion}>
          {/* A bucket shorter than its neighbours is faded and dashed-outlined: its bar is not comparable. */}
          {(data as { partial?: boolean }[]).map((row, i) => (
            <Cell
              key={i}
              fillOpacity={row.partial ? 0.25 : 1}
              stroke={row.partial ? colorOf(bar.key) : undefined}
              strokeDasharray={row.partial ? "3 2" : undefined}
            />
          ))}
        </Bar>
        {line ? (
          <Line
            dataKey={line.key}
            type="linear"
            stroke={colorOf(line.key)}
            strokeWidth={2}
            dot={{ r: 3, fill: colorOf(line.key) }}
            activeDot={{ r: 4 }}
            {...motion}
          />
        ) : null}
      </ComposedChart>
    </Frame>
  );
  return (
    <>
      {chart}
      <ValuesTable label={label} rows={data as Row[]} series={series} />
    </>
  );
}

type Row = { label?: string; heading?: string } & Record<string, number | string | undefined>;

/**
 * The chart's values for a screen reader: the frame is one labelled image, so its
 * numbers are otherwise out of reach. Visually hidden; the chart shows the same.
 */
function ValuesTable({ label, rows, series }: { label: string; rows: Row[]; series: Series[] }) {
  return (
    <table className="sr-only">
      <caption>{label}</caption>
      <thead>
        <tr>
          <th scope="col">Period</th>
          {series.map((s) => (
            <th key={s.key} scope="col">
              {s.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{r.heading ?? r.label}</th>
            {series.map((s) => (
              <td key={s.key}>{r[s.key] ?? ""}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
