# web-next

The shadcn/ui frontend (React 19, Vite, Tailwind v4, shadcn `base-nova` on
Base UI), served at `/next` beside the classic AntD app in `web/`.

## Design system

- The visual decisions (world, signature move) are in `DESIGN.md` at the
  repo root; read it before giving a new surface its look.
- Components come only from `src/components/ui`. Add one with
  `npx shadcn@latest add <name>`; never hand-write it. The shadcn MCP server
  (`.mcp.json`) can search and preview components.
- Colours, spacing and radius come only from the tokens in `src/index.css`.
  No raw palette colours, arbitrary values (`p-[13px]`) or inline styles.
- Restyle a component by adding a variant (or size) in its `ui/` file and use
  it by name.
- `@shadcn/lint` enforces this; the rules and per-component `no-restyle`
  contracts live in `eslint.config.js`. A new contract goes there when a
  component needs one.

The shadcn CLI writes `import { cn } from "cn"` (the `cn` package already in
`dependencies`); `components.json` `aliases.utils` is `"cn"` to match, so there
is no `src/lib/utils.ts`. Verified with a real `shadcn add badge`: the import
resolves and typechecks.

## When lint says no

Read the message: it names the allowed variant or size and the `ui/` file
that defines it. Use that, or add a variant in the `ui/` file. A suppression
needs a line-level `eslint-disable-next-line` with an em-dash reason.

## Shape

Same conventions as `web/`: `src/api/` for the HTTP client and DTO types,
`src/pages/` for routed screens, `src/lib/` for pure helpers, each with a
co-located test. Never import from `web/`; copy a module with its test.

Cross-UI links ("Open in classic UI" / "Open in new UI") only work on the
single-origin server (:8000, `make run`), not on the Vite dev ports.

## Copy rules

Copy and vocabulary follow `PRODUCT.md` and `web/CLAUDE.md`.

- No per-person metrics: an assignee appears only on the work-item detail
  page. No Owner column, no people filter or sort, no people in the command menu.
- Dates display as `5 Nov – 5 Dec 2026`; date inputs stay numeric.
- Health reasons say "P85" in capitals and plain language.
- AA contrast for all text, including placeholders that act as labels.
- Body text is at least 12px; prose is at most ~70ch.

## Gates

Run from `web-next/` (`make check` runs every phase):
`npm run test:coverage`, `typecheck`, `lint`, `format:check`, `knip`,
`build`, and `npm audit --audit-level=high`. Thresholds live in
`vite.config.ts` and `eslint.config.js`. Never add audit ignores. UI changes
are validated in a real browser (Chrome or Playwright) before commit.
