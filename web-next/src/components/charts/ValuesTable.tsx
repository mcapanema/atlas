import { formatDay } from "@/lib/dates";
import type { Series } from "./parts";

type Cell = number | string | [number, number] | null | undefined;
type Row = { label?: string; heading?: string; t?: number } & Record<string, Cell>;

/** A row's first column: its own heading or label, else its day. */
function rowHeading(r: Row): string {
  if (r.heading ?? r.label) return String(r.heading ?? r.label);
  return typeof r.t === "number" ? formatDay(new Date(r.t).toISOString()) : "";
}

/** A value as read aloud: a band's two ends as a range, a missing value as nothing. */
function cellText(v: Cell): string {
  if (Array.isArray(v)) return `${v[0]}–${v[1]}`;
  return v == null ? "" : String(v);
}

/**
 * The chart's values for a screen reader: the frame is one labelled image, so its
 * numbers are otherwise out of reach. Visually hidden; the chart shows the same.
 */
export function ValuesTable({
  label,
  rows,
  series,
  first = "Period",
}: {
  label: string;
  rows: object[];
  series: Series[];
  /** The first column's heading: "Period" for buckets, "Day" for a daily series. */
  first?: string;
}) {
  // The wrapper is what hides it: a table ignores sr-only's 1px width, so a long caption
  // widened the page on a phone.
  return (
    <div className="sr-only">
      <table>
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{first}</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(rows as Row[]).map((r, i) => (
            <tr key={i}>
              <th scope="row">{rowHeading(r)}</th>
              {series.map((s) => (
                <td key={s.key}>{cellText(r[s.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
