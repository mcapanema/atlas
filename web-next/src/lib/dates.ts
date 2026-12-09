// ponytail: hand-built from UTC parts, not Intl: en-GB's "short" month is "Sept" in
// newer ICU and varies by runtime; the product format is fixed at three letters.
export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/** "5 Dec 2026": a calendar date, read in UTC so a zone west of Greenwich doesn't show the day before. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  return `${dayMonth(d)} ${d.getUTCFullYear()}`;
}

/** "5 Nov – 5 Dec 2026"; the start keeps its year only when the years differ. */
export function formatRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const sameYear = start.getUTCFullYear() === new Date(endIso).getUTCFullYear();
  return `${sameYear ? dayMonth(start) : formatDay(startIso)} – ${formatDay(endIso)}`;
}
