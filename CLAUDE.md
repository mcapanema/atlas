# Atlas

Delivery Intelligence Platform for Engineering Managers — observes delivery
data (issues, deployments), understands what's actually happening, predicts
risk, and advises on improvements. Product framing: `README.md`; full
vision: `docs/VISION.md`; technical record: `docs/architecture/overview.md`
+ `docs/adr/`.

## Architecture

Single-deployable monolith, strict Domain-Driven Design, dependencies point
inward:

```
Presentation (app/api, web/)
    ↓
Application (app/application)       — use cases / orchestration
    ↓
Domain (app/domain)                 — entities + ports; stdlib only
    ↑
Infrastructure (app/infrastructure) — SQLAlchemy adapters, connectors, SPA serving
```

Layer import rules are enforced by `tests/test_architecture.py`. Each domain
concept is a vertical slice across all four layers; the slice kinds are
described in `docs/architecture/overview.md`, and `app/domain/CLAUDE.md`
names the exemplar to copy for each kind.

## Tech stack

- **Backend**: Python 3.13+, `uv`, FastAPI, SQLAlchemy 2.0 (async; SQLite
  via aiosqlite, portable to PostgreSQL), Alembic, Pydantic v2, pytest.
- **Frontend**: React 19, TypeScript, Vite, Ant Design, TanStack Query,
  React Router, Vitest.
- **Single deployable**: in production FastAPI serves both the REST API and
  the compiled React app. No separate frontend server outside development.

## Commands

Prefer the Makefile (`make help` for the full list) over raw commands.

| Command | What it does |
|---|---|
| `make install` | install backend + frontend dependencies |
| `make hooks` | install git hooks: pre-commit (ruff check/format and prettier on staged files; the full eslint when a `web/` or `web-next/` TS file is staged) + pre-push (`make check` on the pushed commit); also points `git blame` at `.git-blame-ignore-revs` |
| `make format` | auto-format backend (ruff) and frontend (prettier) |
| `make dev` | run backend + both frontend dev servers together (Ctrl+C stops all) |
| `make test` / `make lint` / `make typecheck` / `make security` | run one phase, both sides |
| `make check` | full local CI gate — every `.github/workflows/ci.yml` job, incl. lockfile dependency sync + Docker build |
| `make migrate` | apply Alembic migrations |
| `make reset-password EMAIL=…` | set a user's password from the terminal (`app/cli.py`) |
| `make run` | build frontend + serve single-service production mode |
| `make docker-up` | run the whole stack in Docker (`docker-compose.yml`) |

On pull requests CI also gates diff coverage of the changed lines, per side
(threshold: diff-cover's `--fail-under` in the `Makefile` and `ci.yml`). CI
and Dependabot are summarized in `CONTRIBUTING.md`.

## Non-negotiable constraints

- Domain layer: zero framework imports, stdlib only.
- Never return an ORM model from an API route — always a Pydantic DTO.
- `uv run mypy` (strict), `uv run ruff check .`, and `uv run ruff format --check .` must pass.
- Complexity ceilings are gates, not suggestions: ruff `C901` and
  `PLR0911/0912/0913/0915` (limits in `pyproject.toml`); ESLint
  `complexity`/`max-*` in `web/` (`eslint.config.js`). Over a
  ceiling? Split the function. A suppression needs a line-level `noqa` /
  `eslint-disable-next-line` with an em-dash reason.
- New backend code follows TDD: failing test first, then implementation.
- Persistence stays portable to PostgreSQL — no SQLite-specific types/SQL
  outside `app/infrastructure/`.
- Don't introduce Kafka, Kubernetes, ClickHouse, Spark, Elasticsearch,
  Redis, or a data warehouse — boring, single-deployable monolith by design
  (`docs/adr/0002-async-ddd-monolith.md`).
- A `ponytail:` comment marks a deliberate simplification and names its
  ceiling and upgrade path — treat it as intent, and read it before
  "fixing" the simplicity.
- A new `/api` route is also an MCP decision: `tests/api/test_mcp_coverage.py` fails until a tool in `app/api/mcp_*.py` calls it or `NOT_FOR_MCP` (`app/api/mcp_coverage.py`) names it with a reason. A write tool also needs the read-write access level. Plan that decision with the feature.

## Where things live

| Path | Purpose |
|---|---|
| `app/domain/` | entities + repository ports, pure Python |
| `app/application/` | use cases / services |
| `app/infrastructure/` | SQLAlchemy adapters, connectors, AI adapter, SPA serving |
| `app/api/` | FastAPI routers + DTOs, composition root (`deps.py`) |
| `app/cli.py` | terminal entry point (`reset-password`); a second composition root |
| `app/config.py` | all runtime config (`ATLAS_`-prefixed `Settings`) |
| `web/` | React frontend (design brief: `PRODUCT.md`) |
| `web-next/` | new shadcn/ui frontend, served at `/next` during the revamp (`web-next/CLAUDE.md`) |
| `migrations/` | Alembic migrations |
| `data/` | the SQLite database (gitignored), shared by local runs and Docker |
| `tests/` | mirrors `app/`, one subtree per layer |
| `docs/architecture/`, `docs/adr/` | architecture overview + ADRs |
| `skills/` | Agent Skills that teach an agent to use the Atlas MCP server (core: `atlas-mcp`) |

Each code directory above has its own CLAUDE.md, which Claude Code loads
automatically when you work with files there. This file holds only what
applies everywhere.

## Keeping CLAUDE.md files current

These files are part of the codebase: update a CLAUDE.md in the same commit
as the change that makes it stale, and fix drift you notice in the same PR.

- Place each rule at the lowest level that still triggers when it's
  needed: cross-cutting → this file; one directory's convention → that
  directory's CLAUDE.md; a gotcha about one file → a comment in that file.
- Document the pattern plus one exemplar, never a list of concepts or
  services — a new vertical slice updates `docs/architecture/overview.md`,
  not the layer CLAUDE.md files.
- Point at the source of truth for tunable values (thresholds, ceilings,
  pinned versions) instead of copying numbers into prose.
- State what *is*; no "today/later" or phase-relative wording — git history
  holds the past.
- A new top-level directory with its own conventions gets a CLAUDE.md and a
  row in the table above.
