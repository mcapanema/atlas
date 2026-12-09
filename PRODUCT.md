# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Engineering Managers (and the directors/VPs above them) responsible for
software delivery across teams and projects. They arrive mid-workflow —
between meetings, before a standup, preparing a status review — to answer
one question fast: "how is delivery actually going, and where is the risk?"
They are data-fluent, live in tools like Linear, GitHub, and Grafana, and
have zero patience for dashboards that decorate instead of inform.

## Product Purpose

Atlas is a Delivery Intelligence Platform: it observes delivery data
(issues, deployments), computes flow metrics, forecasts outcomes
(Monte Carlo), scores delivery health, and gives AI-powered advisory
guidance. It sits on top of project-management tools as an intelligence
layer. Success looks like an EM trusting Atlas's numbers enough to bring
them into a leadership conversation — and acting on a risk before it
becomes a slip.

## Positioning

Atlas replays every tracker event into one vendor-neutral model.
Statistics predict (Monte Carlo, percentiles), the AI only explains, and
every number can show the events behind it.

## Operating Context

- **Sources.** Connectors sync Linear, Jira, GitHub and Datadog into the
  one event model (`app/infrastructure/connectors/`). Atlas observes these
  tools; it never replaces them or writes work back into them.
- **Rituals.** Teams use Atlas in the standup, the retrospective,
  planning, the sprint review and a status update for leadership.
- **Agents.** The same figures reach AI assistants through the Atlas MCP
  server, and the Agent Skills in `skills/` teach an agent to use it.
- **Deployment.** One self-hosted deployable: FastAPI serves the API and
  the web app. The classic UI (`web/`) and the new UI (`web-next/`, at
  `/next`) run side by side during the revamp.

## Capabilities and Constraints

- Flow metrics (lead, cycle, queue and touch time, throughput, WIP,
  flow efficiency), cumulative flow, time in state and the bottleneck,
  aging work, bug metrics, DORA, delivery health with reasons, and Monte
  Carlo completion forecasts with a calibration record.
- Metric rules per team decide how each metric counts (types, wait and
  blocked states, working days, holidays, aging percentile).
- **No per-person metrics.** People appear only on a work item; there are
  no rankings, owner columns or people filters.
- Durations and dates are percentiles (P50, P85, P95), never single
  promises.

## Brand Personality

Sharp, analytical, dense. A power tool for data people — high information
density handled with taste, terminal-adjacent confidence, numbers first.
The tone is a senior analyst who has already done the work: precise,
direct, never breathless. Emotional goal: the calm competence of an
instrument you trust, not the excitement of a pitch deck.

Reference points (specifically):
- **Linear** — tight type scale, keyboard-fast feel, dense lists that stay
  legible, restraint as identity.
- **Grafana / Datadog** — chart-first ops density: panels of time series,
  thresholds, and status readable at a glance.
- **Stripe Dashboard** — financial-grade data presentation: impeccable
  tables, quiet color, figures you trust at face value.

## Anti-references

- **Generic admin template** — the stock Ant Design look: undifferentiated
  AntD blue, default cards, template feel (roughly the current state; the
  thing to design away from).
- **Executive BI gloss** — PowerBI/Tableau-style glossy KPI tiles, gradient
  hero metrics, dashboard-as-poster.
- **Jira / enterprise chrome** — crowded toolbars, nested menus,
  configuration crowding out content.
- **Startup landing aesthetics** — gradients, glassmorphism, oversized
  display type leaking into app UI.

## Evidence on Hand

Atlas is an internal tool. Its only real data is each organization's own
delivery data, synced from its connected trackers. There are no customers,
testimonials, case studies, pricing or benchmarks: never invent them. Demo
or sample figures are labelled as such.

## Product Principles

From `docs/VISION.md`:

1. **Delivery intelligence, not project management.** Atlas observes the
   trackers; it does not become one.
2. **AI explains, statistics predict.** Forecasts come from statistical
   models; the LLM explains them and never produces them.
3. **Events are the source of truth.** Every metric is rebuilt from the
   event history, so it can be recomputed and traced.
4. **Explainability first.** Every recommendation names the metrics,
   practices and history behind it.
5. **Continuous improvement, not reporting.** Success is a team that
   improves, and the same metrics show whether a change worked.

## Design Principles

1. **Numbers are the interface.** Every screen exists to answer an EM's
   question; data leads, chrome recedes. If an element doesn't help read a
   number or act on it, it goes.
2. **Density with hierarchy.** Dense is a feature for this audience — but
   only when hierarchy makes it scannable. Earn each row of density with
   clear structure; never trade legibility for compactness.
3. **Honest uncertainty.** Forecasts are probabilistic (percentiles, not
   promises) and health scores have reasons. Show confidence and its
   limits; never let decoration inflate false certainty.
4. **Earned familiarity.** Standard affordances, consistent component
   vocabulary, no invented controls. The tool disappears into the task.
5. **Signal over status.** Lead with what changed and what's at risk, not
   vanity metrics. A flat "everything is fine" screen should be quiet;
   risk should be impossible to miss.

## Accessibility & Inclusion

WCAG 2.1 AA: ≥4.5:1 contrast for body text (≥3:1 for large text), full
keyboard navigability, visible focus states, `prefers-reduced-motion`
alternatives for all animation. Charts and status indicators should not
rely on color alone where practical (labels, shapes, thresholds) — this is
a metrics product; color-blind EMs must be able to read it.
