# app/infrastructure/

Adapters. Everything database-, framework-, or connector-specific lives
here — this is the only layer allowed to import SQLAlchemy, aiosqlite, or
connector SDKs. It never imports `app.application` or `app.api`
(enforced by `tests/test_architecture.py`).

## Layout

- `database/base.py` — the single `DeclarativeBase` (`Base.metadata` is the
  one source of truth Alembic and tests build from).
- `database/session.py` — `build_sessionmaker(database_url, echo, journal_mode)`, built
  once per app lifecycle (in `app/main.py`'s lifespan), not per-request. It
  sets the SQLite journal mode once, before the pool opens; the `connect`
  hook only enforces foreign keys and warns when the file's mode differs.
- `database/lease.py` — `acquire_sqlite_lease(database_url)`: the
  cross-process guard on a SQLite file (file locks don't cross Docker's
  VM). Every composition root takes it before `build_sessionmaker` and
  releases it on shutdown.
- `database/types.py` — cross-dialect column types. `UTCDateTime` wraps
  `DateTime(timezone=True)` to reattach UTC after SQLite's naive read;
  every persisted timestamp column uses it.
- `secrets.py` — `cipher_for(key_file)`, the Fernet cipher for stored
  connector credentials. The key file is created atomically on first use
  (`app/main.py`'s lifespan calls it at startup) and must be backed up with the DB; losing it means re-entering the credentials.
- `credential_checks.py` — `ProviderCredentialVerifier`: checks a credential
  with Linear/GitHub/OpenRouter/Datadog/Jira before it is stored. A rejection raises
  `CredentialCheckError` (422); an outage propagates as `DataSourceError`/
  `AdvisorError` (502), decided by `is_rejection(status)` (defined in `ai/key_check.py`).
- `repositories/<concept>.py` — the ORM model (`<Concept>Model`) + the
  adapter class implementing the Domain `Protocol`. Include
  `to_domain()`/`from_domain()` mappers — an ORM instance must never leak
  out of this file as itself; always convert to/from the Domain entity.
- `repositories/__init__.py` — imports every concept submodule. This is
  load-bearing: it's how a model gets registered on `Base.metadata` for
  Alembic autogenerate and for `tests/conftest.py`'s
  `Base.metadata.create_all`. Forgetting to add the import here means your
  new table silently doesn't exist in tests or migrations.
- `repositories/batching.py` — `chunked()` splits an id list into bounded
  `IN (...)` batches, under SQLite's bind-parameter ceiling (the size and
  its reasoning are in the module's ponytail docstring). Any query whose id
  list grows with the dataset goes through it; exemplar:
  `repositories/events.py`.
- `connectors/<vendor>/` — one package per external system (e.g.
  `linear/`, `jira/`), containing the vendor API client, pure payload→`Source*`
  mapping functions, and the `DeliveryDataSource` adapter. Vendor payloads
  and SDK types must never leave this package. `linear/` and `github/` speak
  GraphQL (shared helpers in `graphql.py`); `datadog/` and `jira/` speak REST.
  Every mapper caps person names, emails and event details with
  `connectors/people.py`.
- `ai/` — the LLM adapter (`OpenRouterAdvisor` implementing the Domain
  `AdvisorPort`, calling OpenRouter's chat-completions API with plain httpx —
  no provider SDK) plus `ai/knowledge/*.md`, the versioned knowledge base its
  system prompt is grounded in. OpenRouter must never be called outside this
  package, and Pydantic models here (`AdviceOut`, `GuidanceOut`) are wire format only —
  always convert to Domain entities before returning.
- `http_errors.py` — `describe_http_error(exc)`, the text every adapter puts
  in its error for an httpx failure (`ClassName: message`; httpx timeouts
  carry no message, so `{exc}` alone prints nothing).
- `static.py` — `mount_spa(app)`, serves the compiled React build in
  production; a no-op when `web/dist` doesn't exist (dev mode). Must be the
  *last* thing registered in `create_app()` — it's a catch-all route and
  would otherwise swallow API 404s.

Changed or added a model? Follow the workflow in `migrations/CLAUDE.md` in
the same commit — `tests/infrastructure/test_migrations.py` fails on
model/migration drift.

## Portability

Persistence must stay portable to PostgreSQL. Prefer SQLAlchemy-generic
column types (`Uuid`, `DateTime(timezone=True)`, `String(n)`) over
SQLite-specific ones — they render per-dialect. No raw SQL that only works
on SQLite.

## Testing

`tests/infrastructure/` runs each adapter against a real (in-memory)
SQLite DB via the `session`/`sessionmaker` fixtures in `tests/conftest.py`
— this is the layer where hitting a real database in tests is correct, not
a smell.
