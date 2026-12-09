# Design

The visual system of the new UI (`web-next/`). Product context and users:
`PRODUCT.md`. Token values live in `web-next/src/index.css`; this file names
the decisions, not the numbers.

## World: Cobalt, with the fan chart as its signature

Atlas is an Operate surface: an Engineering Manager reads it between
meetings. The world lends only type, palette, density and one signature
move; layout, navigation and controls are standard shadcn/ui.

- **Palette.** Near-white ground, one cobalt accent (`--primary`, also
  `--chart-1`), status colours only where they carry meaning (`--status-*`).
  Dark mode redefines every token.
- **Type.** Figtree for text; JetBrains Mono for figures (`.figure`), so
  numbers align in columns.
- **Density.** Sections group figures under the question they answer; a
  card per metric, with its meaning in a plain sentence below the figure.

## Signature: honest uncertainty drawn as width

A forecast is never a single date. The completion forecast
(`web-next/src/components/charts/ForecastFan.tsx`, data from
`web-next/src/lib/fan.ts`) draws the work finished so far, then the
remaining work as nested cobalt bands, P15–P85 inside P5–P95, around the
median path, reaching the P50, P85 and P95 finish dates printed above it.

When a new surface shows a forecast or a range, draw it the same way: the
range as cobalt band width, the median as the solid line, the dates or
values named in text beside it.
