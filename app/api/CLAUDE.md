# app/api/

Presentation layer — FastAPI routers + DTOs. Depends on Application
(services) and, only for dependency wiring, on the concrete Infrastructure
adapter (`app/api/deps.py` is the composition root — the one place
Presentation is allowed to know a concrete adapter exists; the terminal
entry point `app/cli.py` is the only other one).

## Rules

- Never return an ORM model or a Domain entity directly from a route
  handler — always `<Concept>Read.model_validate(...)`. DTOs live in
  `schemas.py`: `<Concept>Read` for output (`from_attributes=True` to
  validate straight from an entity), and for validated input
  `<Concept>Create` (a new resource), `<Concept>Write` (a replace/patch
  of existing state, e.g. `SyncScheduleWrite`), or `<Action>Request` (the
  options of an action endpoint, e.g. `SyncRequest`).
- `deps.py` holds the FastAPI `Depends` chain: `get_session`
  (commit-on-success / rollback-on-error; `scope="function"`, so the
  commit lands before the response is sent — a 2xx means durable) →
  `get_<concept>_service` (constructs the service with its concrete
  adapters). See the `ponytail:` comment on `get_session` for the
  deliberate transaction-scope boundary — read it before "fixing" it.
- **409-until-configured**: a dependency backed by an external integration
  (`get_linear_source`, `get_jira_source`, `get_code_host_source`, `get_advisor_port`)
  raises `409 Conflict` with a human-readable detail while its stored credential is missing
  (ADR-0005, ADR-0027). A new integration follows the same pattern — never a 500,
  never a silent fallback.
- **Analytics scope**: metrics/forecasts/recommendations endpoints take
  `ScopeDep` from `scope.py` — exactly one of `team_id`/`project_id`
  (422 otherwise) and the scope must exist (404). A new scoped endpoint
  reuses it; fabricating empty analytics for an unknown id is a bug (it
  once meant paying for an LLM call on a typo'd UUID).
- **Error semantics belong to `create_app()`'s exception handlers**
  (`app/main.py`): `ValueError` → 422 (domain invariants surfacing after
  Pydantic validation — see the ponytail comment there),
  `IntegrityError` → 409, `DataSourceError` / `AdvisorError` → 502.
  Routers don't try/except these — raise the Domain/port error and let
  the handler translate.
- One router per concept (`<concept>.py`,
  `APIRouter(prefix="/api/<concept>", tags=[...])`), registered in
  `app/main.py`'s `create_app()`. Deliberate exceptions: `health.py`
  serves bare `/health`; `docs.py` serves Swagger UI at `/api/docs` and
  the schema at `/api/openapi.json` (FastAPI's own docs URLs are off, so
  the docs sit behind sign-in); `advisor.py` mounts at `/api/recommendations`
  (named for what it returns); `connectors.py` nests actions per vendor
  (`POST /api/connectors/{linear|jira}/sync`, `POST /api/connectors/github/sync`, `POST /api/connectors/datadog/sync`); `metric_rules.py` is prefix-less
  because it serves both `/api/organizations/{id}/metric-rules` and
  `/api/teams/{id}/metric-rules`; `sync_schedules.py` mounts at
  `/api/organizations` and serves `/{id}/sync-schedule`, nested under the
  organization it schedules.
- **Background recompute** (`recompute.py`): the in-process
  `RecomputeRunner` (one asyncio task, no queue) rewrites snapshot history
  after a rule change. A new schedule stops it at the next scope boundary
  and restarts it with every pending scope; each scope is one session and
  one commit; the lifespan resumes organizations left "running". A route
  that changes rules does its write inside `async with runner.paused()`
  (stop first, write and commit, then `queue`): a running scope holds
  SQLite's write lock. Never `cancel()` a task inside a DB call: aiosqlite
  keeps running the statement, and the connection can leak with its write
  transaction open ("database is locked" until restart).
- **Background advice** (`advice_runner.py`): the in-process
  `AdviceRunner` generates advice / meeting prep as one asyncio task per
  stored `AdviceRun`; a start for a key with a live run returns that run. `POST` starts (202,
  409 until configured), `GET` reads the latest run for the same request
  params (`null` if none, no key needed); the GET key is built from the
  request params, never from defaults the runner resolves.
  A task never holds a transaction across the LLM call (build context,
  commit and close; call the port; store the outcome in a new session),
  and the lifespan fails runs a restart left running.
- **Auto sync** (`auto_sync.py`, ADR-0014): the in-process
  `AutoSyncRunner` ticks every minute and syncs each organization whose
  schedule has a due slot by running it through `SyncJobRunner` (own
  session + commit inside `recompute.paused()`; the outcome is recorded in a
  second session; each configured tracker (Linear, Jira) syncs in turn, and
  one tracker's failure, including a source-construction error or a refused
  start, is recorded as `"<Label>: <error>"` without stopping the other;
  when GitHub is configured, a `code` job follows once at least one tracker
  succeeded, and its failure only logs; when Datadog is
  configured, a `datadog` job follows that, also after a GitHub failure, and
  its failure only logs). Every sync entry point runs as a `SyncJobRunner` job,
  which holds `SyncJobRunner.lock` and commits inside it — the
  organization sync (`POST /api/connectors/{linear|jira}/sync`), the team sync
  (`POST /api/connectors/{linear|jira}/teams/{team_id}/sync`), the code sync
  (`POST /api/connectors/github/sync`, `start_code`) and the Datadog sync
  (`POST /api/connectors/datadog/sync`, `start_datadog`: services and
  deployments, then incidents, in one transaction) start one and
  answer `202` with it (`GET /api/connectors/<vendor>/jobs/{job_id}` reads
  it). The runner takes the job's body (`JobBody`); a new sync kind adds a
  `start_*`/`run_*` pair and a `SyncKind` value, never a second runner, or
  two syncs race on the same rows.
- `mount_spa()` must be registered last in `create_app()` — the rule and
  its reason are owned by `app/infrastructure/CLAUDE.md`.
- **MCP facade** (`mcp_server.py`): the MCP server's tools call Atlas's own
  REST API in-process (httpx `ASGITransport`) and return compact text —
  never duplicate scope validation, DTO mapping, or error semantics inside
  a tool, and never return raw endpoint JSON (chat context windows are the
  budget). Text that `app/domain/advisor/render.py` already renders is not
  re-rendered here: parse the endpoint JSON with its `*Read` DTO, rebuild
  the domain value, and call the shared renderer (exemplar:
  `_aging_from_json` + `render_aging`). Tools call the API only through
  `call_api` (`mcp_client.py`) with a literal route template and its
  values in `path={...}` — never an f-string (`tests/api/test_mcp_coverage.py`
  reads the calls statically and fails on an `/api` route that no tool calls
  and `NOT_FOR_MCP` does not name); a new tool name also goes into
  `docs/GUIDE.md` and into the `## Tool catalog` of
  `skills/atlas-mcp/SKILL.md` (`tests/test_skills.py`). `create_app()` builds one
  server per `McpAccess` (`app.state.mcp_servers`) and mounts `McpGate`
  (`mcp_gate.py`) at `/mcp/{token}` (before `mount_spa`); the gate checks
  the user's token and forwards to the server for its access level
  (ADR-0032). `lifespan` must run each server's
  `session_manager.run()` for it to serve. A tool registered outside
  `add_config_write_tools` is visible to read tokens; the annotation test in
  `tests/api/test_mcp_coverage.py` enforces the split.
- **Auth** (ADR-0028): every router except `health` and `auth` is
  included in `create_app()` with `require_signed_in` (a valid
  `atlas_session` cookie, else 401); `tests/api/test_auth_guard.py` fails on
  an unguarded `/api` route. Routes that need *who* take `CurrentUserDep`
  (admin-only: `AdminDep`, or `require_admin` on the router like
  `users.py`). The MCP facade's in-process calls pass `INTERNAL_HEADER`
  with `app.state.internal_token` instead of a session. The sign-in lock
  (`SignInThrottle`) lives on `app.state.sign_in_throttle` and
  `get_auth_service` hands it to each per-request `AuthService` — state
  that must outlive a request never lives in a service.
- **Exposure** (`exposure.py`, ADR-0012): `LocalOnlyMiddleware` serves the
  UI and every `/api/*` route to loopback, unproxied requests only; the
  MCP mount's shape, `/mcp/<segment>/…`, is the one public path, and
  `McpGate` answers 404 to an unknown token there. The mount takes any Host
  but only loopback `Origin`s (`MCP_TRANSPORT_SECURITY`). A new route needs nothing — it is
  local-only by default. A test client or in-process caller uses
  `base_url="http://localhost"`.

## Testing

`tests/api/` drives the full stack through an `httpx.AsyncClient` (the
`client` fixture in `tests/conftest.py`, backed by the in-memory test DB)
— this is the layer where you assert on HTTP status codes and JSON shapes,
not internals.
