"""MCP endpoint tests.

The `client`/`test_app` fixtures don't run the app lifespan, but the MCP
session manager must be running — so these tests build their own app and
enter `session_manager.run()` of each MCP server explicitly. The MCP client
is wired to the app in-process via an httpx ASGITransport factory, with a
token from `create_mcp_token`.
"""

import asyncio
import logging
from collections.abc import AsyncIterator, Iterator
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import httpx2
import pytest
import uvicorn
from fastapi import FastAPI, HTTPException
from httpx import ASGITransport
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import CallToolResult, TextContent
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api import mcp_server
from app.api.deps import NO_TRACKER, get_jira_source, get_linear_source
from app.api.mcp_client import call_api
from app.api.mcp_server import _aging_from_json, _dora_from_json
from app.api.schemas import AgingItemRead, AgingWipRead, DoraMetricsRead
from app.domain.auth.tokens import hash_token
from app.domain.credentials.entities import Credential, Integration
from app.domain.metrics.aging import AgingItem, AgingWip
from app.domain.metrics.dora import DoraMetrics
from app.domain.sync.port import DataSourceError
from app.domain.sync.source import SourceTeam
from app.domain.teams.entities import TrackerSource
from app.domain.work_items.entities import WorkItemType
from app.infrastructure.repositories.auth import SqlAlchemyMcpTokenRepository
from app.main import _RedactSecret, create_app
from tests.api.helpers import (
    create_mcp_token,
    create_org_and_team,
    create_team,
    days_ago,
    seed_dora_deployment,
    settle,
    sign_in,
    store_credential,
    use_calendar_days,
)
from tests.fakes import FakeDataSource


@pytest.fixture(autouse=True)
def _drop_token_masks() -> Iterator[None]:
    """create_app() masks MCP tokens on the global uvicorn.access logger; undo it per test."""
    yield
    for name in ("uvicorn.access", "uvicorn.error"):
        logger = logging.getLogger(name)
        for mask in [f for f in logger.filters if isinstance(f, _RedactSecret)]:
            logger.removeFilter(mask)


@asynccontextmanager
async def running_app(sessionmaker: async_sessionmaker[AsyncSession]) -> AsyncIterator[FastAPI]:
    app = create_app()
    app.state.sessionmaker = sessionmaker
    async with AsyncExitStack() as stack:
        for server in app.state.mcp_servers.values():
            await stack.enter_async_context(server.session_manager.run())
        yield app


@asynccontextmanager
async def mcp_session(app: FastAPI, token: str) -> AsyncIterator[ClientSession]:
    # mcp 2.x's streamable_http_client takes an httpx2.AsyncClient (the SDK's
    # own vendored httpx fork), not a plain httpx.AsyncClient — everything
    # else in this file still talks to the app via regular httpx.
    async with (
        httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app),
            follow_redirects=True,
        ) as http_client,
        streamable_http_client(f"http://test/mcp/{token}/", http_client=http_client) as (
            read,
            write,
        ),
        ClientSession(read, write) as session,
    ):
        await session.initialize()
        yield session


@asynccontextmanager
async def seed_client(app: FastAPI, *, is_admin: bool = False) -> AsyncIterator[httpx.AsyncClient]:
    """A signed-in REST client for seeding data; the MCP tools need a token, not a session."""
    _, token = await sign_in(app.state.sessionmaker, is_admin=is_admin)
    async with httpx.AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://localhost",
        cookies={"atlas_session": token},
    ) as client:
        yield client


async def raw_mcp_post(
    app: FastAPI, token: str, headers: dict[str, str] | None = None
) -> httpx.Response:
    """A bare POST to the MCP endpoint — enough to tell a served token from a refused one."""
    transport = ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        return await client.post(f"/mcp/{token}/", json={}, headers=headers)


def tool_text(result: object) -> str:
    """First content block of a CallToolResult as text."""
    content = result.content[0]  # type: ignore[attr-defined]
    assert isinstance(content, TextContent)
    return content.text


@pytest.mark.parametrize(
    "origin",
    [
        "http://attacker.example:8000",  # DNS rebinding: the page's own origin
        "https://attacker.example",
        "http://localhost.attacker.example:8000",
        "null",  # sandboxed iframe
    ],
)
async def test_a_foreign_web_page_cannot_call_the_mcp_server(
    sessionmaker: async_sessionmaker[AsyncSession], origin: str
) -> None:
    async with running_app(sessionmaker) as app:
        token = await create_mcp_token(sessionmaker)
        host = origin.partition("://")[2] or "localhost:8000"
        response = await raw_mcp_post(app, token, {"host": host, "origin": origin})
    assert (response.status_code, response.text) == (403, "Invalid Origin header")


@pytest.mark.parametrize(
    "headers",
    [
        {"host": "abc.trycloudflare.com", "x-forwarded-for": "203.0.113.1"},  # cloud connector
        {"host": "localhost:8000"},  # Claude Code on this machine
        {"host": "localhost:8000", "origin": "http://localhost:6274"},  # MCP Inspector
        {"host": "127.0.0.1:8000", "origin": "http://127.0.0.1:6274"},
        {"host": "[::1]:8000", "origin": "http://[::1]:6274"},
        {"host": "localhost", "origin": "http://localhost"},
    ],
)
async def test_connectors_and_local_pages_pass_the_origin_check(
    sessionmaker: async_sessionmaker[AsyncSession], headers: dict[str, str]
) -> None:
    async with running_app(sessionmaker) as app:
        token = await create_mcp_token(sessionmaker)
        response = await raw_mcp_post(app, token, headers)
    # Past the transport checks: the empty body is what gets refused.
    assert response.status_code not in (403, 404, 421)


async def test_a_valid_token_reaches_the_mcp_server(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        token = await create_mcp_token(sessionmaker)
        async with mcp_session(app, token) as session:
            tools = await session.list_tools()

    assert "list_scopes" in [t.name for t in tools.tools]


async def test_an_unknown_token_is_404(sessionmaker: async_sessionmaker[AsyncSession]) -> None:
    async with running_app(sessionmaker) as app:
        response = await raw_mcp_post(app, "atlas_mcp_nope")

    assert (response.status_code, response.text) == (404, "Not Found")


def test_the_token_mask_covers_every_uvicorn_logger() -> None:
    create_app()
    for name in ("uvicorn.access", "uvicorn.error"):
        masks = [f for f in logging.getLogger(name).filters if isinstance(f, _RedactSecret)]
        assert len(masks) == 1, name


async def test_a_websocket_with_an_unknown_token_is_closed_not_answered_over_http(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    sent: list[dict[str, object]] = []

    async def receive() -> dict[str, object]:
        return {"type": "websocket.connect"}

    async def send(message: dict[str, object]) -> None:
        sent.append(message)

    scope = {
        "type": "websocket",
        "path": "/mcp/nope/",
        "raw_path": b"/mcp/nope/",
        "headers": [(b"host", b"localhost")],
        "query_string": b"",
        "root_path": "",
        "scheme": "ws",
        "server": ("localhost", 80),
        "client": ("127.0.0.1", 1),
        "subprotocols": [],
    }
    async with running_app(sessionmaker) as app:
        await app(scope, receive, send)  # type: ignore[arg-type]

    assert [m["type"] for m in sent] == ["websocket.close"]
    assert sent[0]["code"] == 1008


async def test_a_revoked_token_stops_working_at_once(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app, seed_client(app) as client:
        issued = (await client.post("/api/mcp-tokens", json={"name": "Claude"})).json()
        async with mcp_session(app, issued["token"]) as session:
            assert not (await session.call_tool("list_scopes", {})).is_error

        revoked = await client.delete(f"/api/mcp-tokens/{issued['id']}")
        response = await raw_mcp_post(app, issued["token"])

    assert revoked.status_code == 204
    assert response.status_code == 404


async def test_removing_a_user_ends_their_mcp_tokens(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app, seed_client(app, is_admin=True) as admin:
        token = await create_mcp_token(sessionmaker, email="leaver@atlas.test")
        users = (await admin.get("/api/users")).json()
        [leaver] = [u for u in users if u["email"] == "leaver@atlas.test"]
        served = await raw_mcp_post(app, token)

        removed = await admin.delete(f"/api/users/{leaver['id']}")
        response = await raw_mcp_post(app, token)

    assert served.status_code < 500
    assert served.status_code != 404
    assert removed.status_code == 204
    assert response.status_code == 404


async def _fail(*_: object, **__: object) -> None:
    raise OperationalError("UPDATE mcp_tokens", {}, Exception("database is locked"))


@pytest.mark.parametrize(
    "target",
    [
        (SqlAlchemyMcpTokenRepository, "touch"),  # the last_used_at write
        (AsyncSession, "commit"),  # the gate's commit of that write
    ],
)
async def test_a_failed_last_used_write_still_serves_the_token(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    target: tuple[type, str],
) -> None:
    async with running_app(sessionmaker) as app:
        token = await create_mcp_token(sessionmaker)
        monkeypatch.setattr(*target, _fail)
        async with mcp_session(app, token) as session:
            tools = await session.list_tools()

    assert "list_scopes" in [t.name for t in tools.tools]
    # Only the warnings: the client-side httpx2 logger echoes the URL.
    warnings = "\n".join(r.getMessage() for r in caplog.records if r.levelno == logging.WARNING)
    assert "last used" in warnings
    assert token not in warnings
    assert hash_token(token) not in warnings


async def test_uvicorn_access_log_masks_every_mcp_token(
    sessionmaker: async_sessionmaker[AsyncSession],
    caplog: pytest.LogCaptureFixture,
) -> None:
    async with running_app(sessionmaker) as app:
        tokens = [
            await create_mcp_token(sessionmaker, email=f"agent{n}@atlas.test") for n in (1, 2)
        ]
        # log_config=None: keep pytest's logging (uvicorn would replace the
        # handlers); the real access logger still formats the real request.
        server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=0, log_config=None, lifespan="off")
        )
        serving = asyncio.create_task(server.serve())
        async with asyncio.timeout(10):
            while not server.started:  # noqa: ASYNC110 — uvicorn exposes a flag, not an Event
                await asyncio.sleep(0.01)
        port = server.servers[0].sockets[0].getsockname()[1]
        try:
            with caplog.at_level(logging.INFO, logger="uvicorn.access"):
                async with httpx.AsyncClient(trust_env=False) as client:
                    for token in tokens:
                        await client.post(f"http://127.0.0.1:{port}/mcp/{token}/", json={})
        finally:
            server.should_exit = True
            async with asyncio.timeout(10):
                await serving

    # The mask on the global uvicorn.access logger was installed by create_app() inside
    # running_app (and is removed by the autouse _drop_token_masks fixture).
    # Only the server's access log: the client-side httpx logger echoes the URL.
    access = "\n".join(r.getMessage() for r in caplog.records if r.name == "uvicorn.access")
    assert not [token for token in tokens if token in access]
    assert access.count("/mcp/***/") == 2


@pytest.mark.parametrize(
    # The second would reach GET /api/organizations if it were not quoted.
    "team_id",
    ["x/../y", "../organizations?"],
)
async def test_call_api_quotes_path_values(test_app: FastAPI, team_id: str) -> None:
    with pytest.raises(ToolError, match=r"^Atlas API (404|422):"):
        await call_api(
            test_app, "GET", "/api/teams/{team_id}/metric-rules", path={"team_id": team_id}
        )


async def test_list_scopes_tool(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            await create_team(client)

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            tools = await session.list_tools()
            assert "list_scopes" in [t.name for t in tools.tools]

            result = await session.call_tool("list_scopes", {})
            assert not result.is_error
            text = tool_text(result)
            assert "Acme" in text  # organization from create_team
            assert "Platform" in text  # team from create_team
            assert "(sprint 14d)" in text  # the team's sprint_length_days rule


async def test_list_scopes_names_every_team_of_a_project(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            org_id, home = await create_org_and_team(client)
            other = (
                await client.post("/api/teams", json={"organization_id": org_id, "name": "Mobile"})
            ).json()["id"]
            project = (
                await client.post("/api/projects", json={"team_id": home, "name": "Apollo"})
            ).json()["id"]
            for team_id in (home, other):
                await client.post(
                    "/api/work-items",
                    json={"team_id": team_id, "title": "x", "project_id": project},
                )

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            text = tool_text(await session.call_tool("list_scopes", {}))

    assert f"- {project}  Apollo (teams {home}, {other})" in text


async def test_meeting_brief_composes_digest(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("meeting_brief", {"team_id": team_id})
            assert not result.is_error
            text = tool_text(result)
            assert "Flow metrics" in text
            assert "Delivery health" in text
            assert "Aging WIP" in text
            assert "Time in state" in text


async def test_meeting_brief_scope_errors_surface(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:  # noqa: SIM117
        # mcp_session must nest because it depends on the app from running_app.
        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            # No scope at all -> the REST 422 detail must reach the model.
            result = await session.call_tool("meeting_brief", {})
            assert result.is_error
            assert "exactly one" in tool_text(result)

            # Unknown team -> the REST 404 detail must reach the model.
            result = await session.call_tool(
                "meeting_brief",
                {"team_id": "00000000-0000-0000-0000-000000000000"},
            )
            assert result.is_error
            assert "not found" in tool_text(result)


async def test_drilldown_tools(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)
            item = await client.post(
                "/api/work-items", json={"team_id": team_id, "title": "Fix login flake"}
            )
            assert item.status_code == 201

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            items = await session.call_tool("list_work_items", {"team_id": team_id})
            assert not items.is_error
            assert "Fix login flake" in tool_text(items)

            aging = await session.call_tool("aging_wip", {"team_id": team_id})
            assert not aging.is_error
            assert "Aging WIP" in tool_text(aging)

            fc = await session.call_tool("forecast", {"team_id": team_id})
            assert not fc.is_error
            text = tool_text(fc)
            assert "Remaining:" in text
            assert "outcomes" not in text  # the raw bucket array must never leak


async def test_run_sync_surfaces_unconfigured_connector(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            org = await client.post("/api/organizations", json={"name": "Acme"})
            org_id = org.json()["id"]

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("run_sync", {"organization_id": org_id})
            assert result.is_error
            # The 409-until-configured detail must reach the model verbatim.
            assert "Connectors page" in tool_text(result)
            assert NO_TRACKER in tool_text(result)


class _BlockingSource(FakeDataSource):
    """Holds the sync inside fetch_teams until `release` is set."""

    def __init__(self) -> None:
        super().__init__(teams=[SourceTeam(external_id="lt1", name="Platform")])
        self.release = asyncio.Event()

    async def fetch_teams(self) -> list[SourceTeam]:
        await self.release.wait()
        return await super().fetch_teams()


class _FailingSource(FakeDataSource):
    async def fetch_teams(self) -> list[SourceTeam]:
        raise DataSourceError("Linear API returned HTTP 500")


_JIRA = Credential(Integration.JIRA, "tok", owner="a@acme.com", site="acme.atlassian.net")


async def _run_sync(
    app: FastAPI, source: FakeDataSource, jira: FakeDataSource | None = None
) -> CallToolResult:
    sessionmaker = app.state.sessionmaker
    await store_credential(sessionmaker, Credential(Integration.LINEAR, "lin"))
    app.dependency_overrides[get_linear_source] = lambda: source
    if jira is not None:
        await store_credential(sessionmaker, _JIRA)
        app.dependency_overrides[get_jira_source] = lambda: jira
    async with seed_client(app) as client:
        org_id = (await client.post("/api/organizations", json={"name": "Acme"})).json()["id"]
    token = await create_mcp_token(app.state.sessionmaker)
    async with mcp_session(app, token) as session:
        return await session.call_tool("run_sync", {"organization_id": org_id})


async def test_run_sync_waits_for_the_job_and_reports_counts(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        source = FakeDataSource(teams=[SourceTeam(external_id="lt1", name="Platform")])

        result = await _run_sync(app, source)

    assert not result.is_error
    assert tool_text(result) == (
        "Linear: sync complete: 1 teams, 0 projects, 0 work items, 0 events, "
        "0 divergences, 0 deleted. Snapshots captured."
    )


async def test_run_sync_syncs_linear_and_jira(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        linear = FakeDataSource(teams=[SourceTeam(external_id="lt1", name="Platform")])
        jira = FakeDataSource(
            teams=[SourceTeam(external_id="jt1", name="Mobile")], source=TrackerSource.JIRA
        )

        result = await _run_sync(app, linear, jira)

    assert not result.is_error
    done = (
        "1 teams, 0 projects, 0 work items, 0 events, 0 divergences, 0 deleted. Snapshots captured."
    )
    assert tool_text(result) == f"Linear: sync complete: {done}\n\nJira: sync complete: {done}"


async def test_run_sync_without_tracker_errors(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            org_id = (await client.post("/api/organizations", json={"name": "Acme"})).json()["id"]
        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("run_sync", {"organization_id": org_id})

    assert result.is_error
    assert tool_text(result).endswith(NO_TRACKER)


async def test_run_sync_continues_when_one_tracker_start_fails(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)

    def refused() -> FakeDataSource:
        raise HTTPException(status_code=409, detail="Jira is not ready")

    async with running_app(sessionmaker) as app:
        linear = FakeDataSource(teams=[SourceTeam(external_id="lt1", name="Platform")])
        await store_credential(sessionmaker, _JIRA)
        app.dependency_overrides[get_jira_source] = refused

        result = await _run_sync(app, linear)

    assert result.is_error
    text = tool_text(result)
    assert "Linear: sync complete: 1 teams" in text
    assert text.endswith("Jira: sync failed: Atlas API 409: Jira is not ready")


async def test_run_sync_reports_jira_failing_and_still_syncs_linear(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        linear = FakeDataSource(teams=[SourceTeam(external_id="lt1", name="Platform")])

        result = await _run_sync(app, linear, _FailingSource(source=TrackerSource.JIRA))

    assert result.is_error
    text = tool_text(result)
    assert "Linear: sync complete: 1 teams" in text
    assert text.endswith("Jira: sync failed: Linear API returned HTTP 500")


async def test_run_sync_reports_a_failed_job_as_a_tool_error(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        result = await _run_sync(app, _FailingSource())

    assert result.is_error
    # The SDK prefixes "Error executing tool run_sync: ".
    assert tool_text(result).endswith("Linear: sync failed: Linear API returned HTTP 500")


async def test_run_sync_returns_still_running_after_the_wait(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_WAIT_SECONDS", 0.05)
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        source = _BlockingSource()

        result = await _run_sync(app, source)
        source.release.set()
        await settle(app)

    assert not result.is_error
    assert tool_text(result) == (
        "Linear: sync still running (phase: teams). "
        "Call run_sync again in a minute for its outcome."
    )


async def test_run_sync_does_not_start_jira_while_linear_is_still_running(
    sessionmaker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mcp_server, "RUN_SYNC_WAIT_SECONDS", 0.05)
    monkeypatch.setattr(mcp_server, "RUN_SYNC_POLL_SECONDS", 0.01)
    async with running_app(sessionmaker) as app:
        linear = _BlockingSource()
        jira = FakeDataSource(
            teams=[SourceTeam(external_id="jt1", name="Mobile")], source=TrackerSource.JIRA
        )

        result = await _run_sync(app, linear, jira)
        linear.release.set()
        await settle(app)

    assert not result.is_error
    text = tool_text(result)
    assert "Linear: sync still running" in text
    assert text.endswith("Jira: waits for the Linear sync; call run_sync again.")


async def test_meeting_prompts(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with (
        running_app(sessionmaker) as app,
        mcp_session(app, await create_mcp_token(sessionmaker)) as session,
    ):
        prompts = await session.list_prompts()
        names = [p.name for p in prompts.prompts]
        assert {"daily_standup", "retrospective", "planning"} <= set(names)

        prompt = await session.get_prompt("daily_standup", {"team": "Platform"})
        content = prompt.messages[0].content
        assert isinstance(content, TextContent)
        assert "Platform" in content.text
        assert "meeting_brief" in content.text


async def test_retrospective_prompt_defaults_to_the_teams_sprint(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with (
        running_app(sessionmaker) as app,
        mcp_session(app, await create_mcp_token(sessionmaker)) as session,
    ):
        default = await session.get_prompt("retrospective", {"team": "Platform"})
        asked = await session.get_prompt("retrospective", {"team": "Platform", "sprint_days": "21"})

        default_text = default.messages[0].content
        asked_text = asked.messages[0].content
        assert isinstance(default_text, TextContent)
        assert isinstance(asked_text, TextContent)
        assert "last sprint" in default_text.text
        assert "sprint length" in default_text.text
        assert "window_days=the team's sprint length" in default_text.text
        assert "last 21 days" in asked_text.text
        assert "window_days=21" in asked_text.text


async def _seed_item(
    client: httpx.AsyncClient, team_id: str, title: str, *events: tuple[str, int]
) -> str:
    """A work item with (event type, days ago) events, through the REST API; its id."""
    item = await client.post("/api/work-items", json={"team_id": team_id, "title": title})
    assert item.status_code == 201
    item_id: str = item.json()["id"]
    for type_, days in events:
        response = await client.post(
            "/api/events",
            json={"work_item_id": item_id, "type": type_, "occurred_at": days_ago(days)},
        )
        assert response.status_code == 201
    return item_id


async def test_meeting_brief_names_the_aging_history(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    # Review focus 5: the real tool path, not just the helpers.
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            org_id, team_id = await create_org_and_team(client)
            await use_calendar_days(sessionmaker, org_id)
            await _seed_item(
                client, team_id, "Shipped", ("created", 10), ("started", 6), ("completed", 2)
            )
            stuck_id = await _seed_item(client, team_id, "Stuck", ("created", 10), ("started", 6))

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("meeting_brief", {"team_id": team_id})
            assert not result.is_error
            text = tool_text(result)
            assert (
                "Aging WIP (cycle-time p85 over the last 90 calendar days = 4.0 working days):"
                in text
            )
            (stuck,) = [line for line in text.splitlines() if '"Stuck"' in line]
            assert stuck.endswith("[over p85]")
            assert stuck.removeprefix("- ").split("  ", 1)[0] == stuck_id


async def test_aging_wip_ids_open_the_work_item(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    # Review focus 4: the id an agent reads in aging_wip is one work_item accepts.
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)
            item_id = await _seed_item(client, team_id, "Stuck", ("created", 10), ("started", 6))

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            aging = tool_text(await session.call_tool("aging_wip", {"team_id": team_id}))
            (row,) = [line for line in aging.splitlines() if line.startswith("- ")]
            shown_id = row.removeprefix("- ").split("  ", 1)[0]
            assert shown_id == item_id
            assert ", unassigned" in row

            detail = await session.call_tool("work_item", {"work_item_id": shown_id})
            assert not detail.is_error
            assert '"Stuck"' in tool_text(detail)


async def test_aging_wip_tool_caps_at_fifty_without_pointing_at_itself(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    # Review focus 4: the full-list tool must not tell the model to call itself.
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)
            for n in range(51):
                await _seed_item(client, team_id, f"Item {n}", ("created", 5), ("started", 3))

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("aging_wip", {"team_id": team_id})
            assert not result.is_error
            lines = tool_text(result).splitlines()
            assert len([line for line in lines if line.startswith("- ")]) == 50
            assert lines[-1] == "... and 1 more"


@pytest.mark.parametrize("reference", [timedelta(days=4.25), None])
def test_aging_json_rebuilds_the_domain_value(reference: timedelta | None) -> None:
    # Review focus 1-3: a non-default history and percentile, the no-reference
    # case, and the real wire format (str UUIDs/datetimes, fractional seconds).
    domain = AgingWip(
        now=datetime(2026, 10, 9, 12, tzinfo=UTC),
        cycle_time_percentile=reference,
        items=(
            AgingItem(
                work_item_id=uuid4(),
                title="Fix login\nnow",
                state="In Progress",
                age=timedelta(days=6, hours=3),
                over_percentile=reference is not None,
                assignee="Ada Lovelace",
                blocked=True,
                over_median=reference is not None,
                type=WorkItemType.BUG,
            ),
            AgingItem(
                work_item_id=uuid4(),
                title="Docs",
                state="Review",
                age=timedelta(hours=30, seconds=0.5),
                over_percentile=False,
            ),
        ),
        percentile=70,
        history_days=30,
        cycle_time_median=reference / 2 if reference is not None else None,
    )
    wire = AgingWipRead(
        now=domain.now,
        cycle_time_percentile_seconds=(
            reference.total_seconds() if reference is not None else None
        ),
        cycle_time_median_seconds=(
            domain.cycle_time_median.total_seconds()
            if domain.cycle_time_median is not None
            else None
        ),
        percentile=domain.percentile,
        history_days=domain.history_days,
        items=[
            AgingItemRead(
                work_item_id=item.work_item_id,
                title=item.title,
                state=item.state,
                age_seconds=item.age.total_seconds(),
                over_percentile=item.over_percentile,
                assignee=item.assignee,
                blocked=item.blocked,
                over_median=item.over_median,
                type=item.type,
            )
            for item in domain.items
        ],
    ).model_dump(mode="json")

    assert _aging_from_json(wire) == domain


def test_aging_json_without_a_type_reads_as_a_task() -> None:
    wire = {
        "now": "2026-10-09T12:00:00Z",
        "cycle_time_percentile_seconds": None,
        "cycle_time_median_seconds": None,
        "percentile": 85,
        "history_days": 90,
        "items": [
            {
                "work_item_id": str(uuid4()),
                "title": "Docs",
                "state": "Review",
                "age_seconds": 60.0,
                "over_percentile": False,
                "assignee": None,
                "blocked": False,
                "over_median": False,
            }
        ],
    }

    [item] = _aging_from_json(wire).items

    assert item.type is WorkItemType.TASK


async def test_dora_tool_renders_the_endpoint(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("dora", {"team_id": team_id})
            assert not result.is_error
            # a team without a mapped codebase: the one-line mapping hint, not a 500
            assert tool_text(result).startswith("DORA: no codebase is mapped")


async def test_dora_tool_follows_the_window(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            org_id, team_id = await create_org_and_team(client)
        await seed_dora_deployment(sessionmaker, org_id, team_id)

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            week = await session.call_tool("dora", {"team_id": team_id, "window_days": 7})
            default = await session.call_tool("dora", {"team_id": team_id})

    assert "trailing 7 calendar days" in tool_text(week)
    assert "trailing 30 calendar days" in tool_text(default)


async def test_dora_tool_rejects_an_out_of_range_window(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    async with running_app(sessionmaker) as app:
        async with seed_client(app) as client:
            team_id = await create_team(client)

        async with mcp_session(app, await create_mcp_token(sessionmaker)) as session:
            result = await session.call_tool("dora", {"team_id": team_id, "window_days": 0})

    assert result.is_error


def test_dora_json_rebuilds_the_domain_value() -> None:
    now = datetime(2026, 10, 9, 12, tzinfo=UTC)
    domain = DoraMetrics(
        window_start=now - timedelta(days=30),
        window_end=now,
        codebases=2,
        min_sample=5,
        deployments=6,
        deploys_per_week=1.4,
        deploy_frequency_band="high",
        lead_time_median=timedelta(hours=30, seconds=0.5),
        lead_time_changes=2,
        lead_time_band=None,
        change_failure_rate=0.25,
        failed_deployments=2,
        finished_deployments=8,
        change_failure_band="low",
        restore_median=None,
        restores=0,
        restore_band=None,
        duplicate_deployments=3,
    )

    wire = DoraMetricsRead.of(domain).model_dump(mode="json")

    assert _dora_from_json(wire) == domain
