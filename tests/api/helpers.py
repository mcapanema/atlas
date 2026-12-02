"""Shared builders for API-level tests: create real parent chains via the API."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.deps import mcp_token_service_for
from app.config import get_settings
from app.domain.auth.entities import SESSION_LIFETIME, AuthSession, McpAccess, User
from app.domain.auth.tokens import new_session_token
from app.domain.codebases.entities import Codebase, Deployment, DeploymentStatus
from app.domain.credentials.entities import Credential, Integration
from app.domain.metric_rules.entities import RuleOverrides
from app.infrastructure.repositories.auth import (
    SqlAlchemyAuthSessionRepository,
    SqlAlchemyUserRepository,
)
from app.infrastructure.repositories.codebases import (
    SqlAlchemyCodebaseRepository,
    SqlAlchemyDeploymentRepository,
)
from app.infrastructure.repositories.credentials import SqlAlchemyCredentialRepository
from app.infrastructure.repositories.metric_rules import SqlAlchemyMetricRuleOverridesRepository
from app.infrastructure.secrets import cipher_for
from tests.conftest import PASSWORD_HASH


async def sign_in(
    sessionmaker: async_sessionmaker[AsyncSession],
    *,
    email: str = "member@atlas.test",
    is_admin: bool = False,
) -> tuple[User, str]:
    """Write a user (password: ``conftest.ADMIN_PASSWORD``) and a session; return the raw token.

    Writes through the adapters, not the API, so the scrypt hash is the
    precomputed ``PASSWORD_HASH``. Send the token as the ``atlas_session`` cookie.
    """
    user = User(
        email=email, name=email.split("@")[0], password_hash=PASSWORD_HASH, is_admin=is_admin
    )
    token, token_hash = new_session_token()
    async with sessionmaker() as session:
        await SqlAlchemyUserRepository(session).add(user)
        await SqlAlchemyAuthSessionRepository(session).add(
            AuthSession(token_hash, user.id, expires_at=datetime.now(UTC) + SESSION_LIFETIME)
        )
        await session.commit()
    return user, token


async def create_mcp_token(
    sessionmaker: async_sessionmaker[AsyncSession],
    *,
    access: McpAccess = McpAccess.READ_WRITE,
    email: str = "agent@atlas.test",
) -> str:
    """Write a user (via ``sign_in``) and issue them an MCP token; return its secret."""
    user, _ = await sign_in(sessionmaker, email=email)
    async with sessionmaker() as session:
        issued = await mcp_token_service_for(session).issue(user, "Claude", access)
        await session.commit()
    return issued.secret


async def create_org_and_team(
    client: AsyncClient, *, external_id: str | None = None
) -> tuple[str, str]:
    org = await client.post("/api/organizations", json={"name": "Acme"})
    assert org.status_code in (200, 201)
    org_id: str = org.json()["id"]
    team = await client.post(
        "/api/teams",
        json={"organization_id": org_id, "name": "Platform", "external_id": external_id},
    )
    assert team.status_code in (200, 201)
    team_id: str = team.json()["id"]
    return org_id, team_id


async def create_team(client: AsyncClient) -> str:
    return (await create_org_and_team(client))[1]


async def use_calendar_days(
    sessionmaker: async_sessionmaker[AsyncSession], organization_id: str
) -> None:
    """Make the organization's durations plain calendar time (all seven days work).

    For tests that seed events relative to the wall clock and assert exact
    durations: the default Monday-Friday calendar would make them depend on
    the weekday the suite runs on.

    Writes through the repository, not the rules endpoint: a PATCH starts the
    recompute runner, which the `client` fixture's single in-memory connection
    can't host (see `file_sessionmaker`). Call it before seeding events, so
    there is no history the skipped recompute would have rebuilt.
    """
    async with sessionmaker() as session:
        await SqlAlchemyMetricRuleOverridesRepository(session).save(
            RuleOverrides(
                organization_id=UUID(organization_id),
                overrides={"working_days": [1, 2, 3, 4, 5, 6, 7]},
            )
        )
        await session.commit()


async def settle(app: FastAPI) -> None:
    """Wait for the advice and sync job runners, then the recompute runner, to go idle."""
    advice = getattr(app.state, "advice_runner", None)
    if advice is not None:
        await advice.wait_idle()
    jobs = getattr(app.state, "sync_job_runner", None)
    if jobs is not None:
        await jobs.wait_idle()
    runner = getattr(app.state, "recompute_runner", None)
    if runner is not None:
        await runner.wait_idle()


async def create_work_item(
    client: AsyncClient, *, team_id: str | None = None, title: str = "Ship it"
) -> str:
    if team_id is None:
        team_id = await create_team(client)
    response = await client.post("/api/work-items", json={"team_id": team_id, "title": title})
    assert response.status_code == 201
    work_item_id: str = response.json()["id"]
    return work_item_id


def days_ago(days: int) -> str:
    """ISO timestamp ``days`` days ago, pinned to 12:00 UTC (mid-bucket).

    API endpoints window against the server's wall clock, so tests must
    seed relative to now — but an event exactly N days ago sits on the
    same instant boundary the server buckets by. Anchoring mid-day keeps
    date-bucket assertions (history days, lead-time bins) 12 hours from
    any midnight flip between seeding and the request under test.
    """
    noon = datetime.now(UTC).replace(hour=12, minute=0, second=0, microsecond=0)
    return (noon - timedelta(days=days)).isoformat()


async def store_credential(
    sessionmaker: async_sessionmaker[AsyncSession], credential: Credential
) -> None:
    """Store a connector credential directly, as if it had been entered on the Connectors page."""
    cipher = cipher_for(get_settings().secret_key_file)
    async with sessionmaker() as session:
        await SqlAlchemyCredentialRepository(session, cipher).save(credential)
        await session.commit()


async def remove_credential(
    sessionmaker: async_sessionmaker[AsyncSession], integration: Integration
) -> None:
    """Remove a stored connector credential, as the Connectors page's Remove does."""
    cipher = cipher_for(get_settings().secret_key_file)
    async with sessionmaker() as session:
        await SqlAlchemyCredentialRepository(session, cipher).delete(integration)
        await session.commit()


def stored_status(body: dict[str, object]) -> dict[str, object]:
    """A configured connector status without its save time, after checking that time is aware."""
    saved = body.pop("updated_at")
    assert isinstance(saved, str)
    assert datetime.fromisoformat(saved).tzinfo is not None
    return body


async def seed_dora_deployment(
    sessionmaker: async_sessionmaker[AsyncSession], org_id: str, team_id: str
) -> None:
    """Map one codebase to the team and write one successful production deploy a day ago."""
    codebase = Codebase(
        organization_id=UUID(org_id), name="atlas", external_id="r1", team_id=UUID(team_id)
    )
    finished = datetime.now(UTC) - timedelta(days=1)
    deployment = Deployment(
        codebase_id=codebase.id,
        external_id="d1",
        environment="production",
        sha="abc",
        started_at=finished,
        status=DeploymentStatus.SUCCESS,
        finished_at=finished,
    )
    async with sessionmaker() as session:
        await SqlAlchemyCodebaseRepository(session).add(codebase)
        await SqlAlchemyDeploymentRepository(session).add(deployment)
        await session.commit()
