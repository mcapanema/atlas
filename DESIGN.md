---
name: Atlas
description: Delivery intelligence for Engineering Managers, read like a calibrated instrument.
colors:
  signal-cobalt: "#2547d0"
  signal-cobalt-dark: "#6f8cff"
  instrument-white: "#fbfbfc"
  card-white: "#ffffff"
  graphite-ink: "#17181c"
  quiet-graphite: "#5d6069"
  mist: "#f1f2f4"
  hairline: "#e4e5e9"
  rail: "#f6f6f8"
  steady-green: "#1e8449"
  watch-amber: "#a36700"
  breach-red: "#c8352b"
  ink-teal: "#0f766e"
  ink-slate: "#64748b"
  ink-violet: "#7c3aed"
  ink-ochre: "#b45309"
  cfd-sage: "#3f8a5c"
  cfd-sand: "#b0802a"
typography:
  headline:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Figtree Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
  figure:
    fontFamily: "JetBrains Mono Variable, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "1.25rem"
    fontWeight: 500
    fontFeature: "tnum"
  figure-lg:
    fontFamily: "JetBrains Mono Variable, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "1.5rem"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
spacing:
  card-sm: "12px"
  card: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.signal-cobalt}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 10px"
  button-outline:
    backgroundColor: "{colors.instrument-white}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.lg}"
    height: "32px"
    padding: "0 10px"
  button-outline-hover:
    backgroundColor: "{colors.mist}"
  card:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.xl}"
    padding: "{spacing.card}"
  badge-watch:
    textColor: "{colors.watch-amber}"
    rounded: "{rounded.md}"
  badge-secondary:
    backgroundColor: "{colors.mist}"
    textColor: "{colors.graphite-ink}"
    rounded: "{rounded.md}"
---

# Design System: Atlas

The visual system of the new UI (`web-next/`). Product context and users:
`PRODUCT.md`. The tokens are defined in `web-next/src/index.css` (light in
`:root`, dark in `.dark`); the frontmatter above mirrors the light theme.
Layout, navigation and controls are standard shadcn/ui (`base-nova` on Base
UI): the world lends only type, palette, density and one signature move.

## Overview

**Creative North Star: "The Calibrated Instrument"**

Atlas reads like a gauge you trust: quiet at rest, precise when you look,
honest about its error bars. An Engineering Manager opens it between
meetings to answer one question, and every screen is built to give that
answer before anything else. Chrome recedes; figures, their meaning and
their range lead.

Density is a feature for this audience, earned by hierarchy. Figures sit
in a monospaced face so they align and compare; the sentence that says
what each figure counts sits right under it in the text face. Colour is
scarce: one cobalt accent, and status colours only where they carry a
verdict.

The anti-references in `PRODUCT.md` hold: no stock admin template, no
glossy BI tiles, no enterprise chrome, no landing-page gradients.

**Key Characteristics:**
- One cobalt accent on a near-white ground; everything else is graphite.
- Figures in JetBrains Mono, units and words in Figtree.
- Flat, hairline-bounded cards; no shadows.
- Uncertainty drawn as width (the fan chart), never hidden in one date.
- Every status is a word as well as a colour.

## Colors

A cool, nearly colourless instrument with one cobalt signal and three
status inks.

### Primary
- **Signal Cobalt** (`signal-cobalt`; `signal-cobalt-dark` in dark mode):
  the accent and the first chart series. Primary buttons, focus rings,
  links in context, the selected nav item, the in-progress band, and the
  fan chart's bands and median path.

### Neutral
- **Instrument White** (`instrument-white`): the page ground.
- **Card White** (`card-white`): cards and popovers, one step above the ground.
- **Graphite Ink** (`graphite-ink`): body text and figures.
- **Quiet Graphite** (`quiet-graphite`): meanings, captions, labels and
  axis text. It passes AA on both whites.
- **Mist** (`mist`): secondary and muted surfaces, hover fills, the
  secondary badge.
- **Hairline** (`hairline`): borders, inputs, chart grid.
- **Rail** (`rail`): the sidebar.

### Status
- **Steady Green** (`steady-green`): better, healthy.
- **Watch Amber** (`watch-amber`): worse, watch, the bottleneck badge.
- **Breach Red** (`breach-red`): breach, destructive, errors.

### Chart inks
`ink-teal`, `ink-ochre`, `ink-slate`, `ink-violet` follow cobalt as
series two to five; `cfd-sage` (Done) and `cfd-sand` (To do) are the
cumulative flow phases. The palette's contrast is tested in
`web-next/src/chartTokens.test.ts`. P85 (and any second series beside
cobalt) is `ink-teal`: `ink-ochre` sits too close to Watch Amber, so on a
figure it reads as "worse".

### Named Rules
**The One Signal Rule.** Cobalt is the only accent. A second accent, a
gradient, or a tinted brand surface is not part of this system.

**The Word-and-Colour Rule.** A status colour never stands alone: every
tinted delta or badge also says "better", "worse", "neither better nor
worse", "Bottleneck" or "Low confidence" in words.

## Typography

**Body Font:** Figtree Variable (with ui-sans-serif, system-ui)
**Figure Font:** JetBrains Mono Variable (with ui-monospace, SF Mono, Menlo)

**Character:** A friendly, even grotesque for reading, and a monospaced
face with tabular numerals for anything you compare. Both are self-hosted.

### Hierarchy
- **Headline** (600, 1.5rem, tracking -0.025em): the page title, such as
  the team name.
- **Title** (600, 1.125rem, tracking -0.025em): section headings (h2).
  Subsections step down to 1rem medium (h3) and 0.875rem medium (h4).
- **Lead** (500, 1.125rem, balanced, at most 65ch): the headline sentence
  under the page title that names the risk.
- **Body** (400, 0.875rem): card text, tables, meanings. Prose stays under
  about 70ch.
- **Label** (400, 0.75rem, Quiet Graphite): stat labels, captions, deltas.
  Never below 12px.
- **Figure** (`figure`, 500, 1.25rem, tabular) and **Figure large**
  (`figure-lg`, 600, 1.5rem, tabular): the numbers themselves.

### Named Rules
**The Units-Are-Words Rule.** The monospaced face carries digits only. A
unit or phrase after a number ("a week", "/ week") takes the text face,
smaller and muted (`FigureValue`), so a figure never reads as code. The
letters inside a duration or a date ("2d 23h", "17 Dec 2026") take the
text face too, at the figure's size and ink.

## Layout

A sidebar shell (collapsible, a sheet on phones) and one content column
capped at 80rem (`max-w-7xl`), padded 16px on phones and 24px from `md`.
Sections stack 24px apart, under a sticky section nav. Figures group
under the question they answer ("How fast does work finish?"), on a
4-column grid on wide screens that collapses to one column on phones.
From 768px down the item filters move into a bottom sheet behind one
Filters button, and evidence charts fold behind a disclosure.

## Elevation & Depth

Flat. There are no shadows on surfaces. Depth is tonal: the white card
sits on the near-white ground, bounded by a 1px ring at 10% of the
foreground colour. Popovers, menus and sheets are the only raised layers,
and they use the stock shadcn treatment.

### Named Rules
**The Flat Instrument Rule.** A card is a ring on a slightly lighter
surface. Do not add a shadow to give a card weight; weight comes from its
figure.

## Shapes

Gently rounded and consistent: a 10px base radius (`rounded.lg`) for
controls, 14px (`rounded.xl`) for cards, smaller steps for badges and
small buttons. Badges that can wrap keep an 8px radius instead of a pill.
No sharp corners, no full pills on containers.

## Components

Standard shadcn/ui components, restyled only through variants in
`web-next/src/components/ui/` (the `@shadcn/lint` contracts in
`eslint.config.js` enforce this).

### Buttons
- **Shape:** gently rounded (10px), 32px tall; 44px minimum touch target
  on phones.
- **Primary:** Signal Cobalt with white text, for the one main action.
- **Outline:** the default for page actions (Copy summary, Reset, Use
  actual, Filters): white with a hairline border, Mist on hover.
- **Focus:** a 3px cobalt ring at 50%.

### Badges
- **Watch:** amber text and border, for the bottleneck and low confidence.
- **Secondary:** a filled Mist pill, for neutral markers such as "Longest
  typical stay".
- A badge names what it measures: "Bottleneck" is the largest share of
  in-progress time, "Longest typical stay" the longest median per item.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** Card White on Instrument White.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** a 1px ring at 10% of the foreground colour.
- **Internal Padding:** 16px, or 12px for small cards.

### Stat tiles
A label with an info button, the figure (or a P50 and P85 pair), the
change against the previous period as a word-and-colour delta, one plain
sentence of meaning, and an optional sparkline.

### Navigation
A sidebar with grouped links; the active item takes the Mist accent fill.
On a page, a sticky row of section links.

### Completion forecast fan (signature)
A forecast is never a single date. The completion forecast
(`web-next/src/components/charts/ForecastFan.tsx`, data from
`web-next/src/lib/fan.ts`) draws the work finished so far, then the
remaining work as nested cobalt bands, P15–P85 inside P5–P95, around the
median path, reaching the P50, P85 and P95 finish dates printed above it.

When a new surface shows a forecast or a range, draw it the same way: the
range as cobalt band width, the median as the solid line, the dates or
values named in text beside it.

## Do's and Don'ts

### Do:
- **Do** keep Signal Cobalt as the only accent, on controls, focus and
  the first data series.
- **Do** set figures in `figure` / `figure-lg`, and their units in the
  text face (`FigureValue`).
- **Do** give every figure a one-sentence meaning in Quiet Graphite.
- **Do** say every status in words as well as colour.
- **Do** draw forecasts and ranges as bands (the fan chart), with the
  dates named beside them.
- **Do** keep text at 12px or more and prose under about 70ch.

### Don't:
- **Don't** add shadows to cards or surfaces.
- **Don't** add a second accent colour, gradients, or glass effects.
- **Don't** set words or units in the monospaced face.
- **Don't** show a forecast as a single date without its range.
- **Don't** restyle a shadcn component with ad-hoc classes; add a variant
  in its `ui/` file.
