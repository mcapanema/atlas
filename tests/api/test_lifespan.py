import asyncio
import json
import logging
import re
import time
from collections.abc import Callable
from pathlib import Path
from unittest import mock
from uuid import uuid4

import pytest
from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine

from app.api.auto_sync import AutoSyncRunner
from app.api.deps import advice_run_service_for
from app.api.sync_jobs import SyncJobRequest, SyncJobRunner, get_sync_job_runner
from app.application.advisor.runs import INTERRUPTED
from app.domain.advisor.entities import Persona
from app.domain.advisor.runs import AdviceRun, RunStatus, run_params
from app.domain.organizations.entities import Organization
from app.domain.sync.source import SourceTeam
from app.domain.teams.entities import TrackerSource
from app.infrastructure.database.base import Base
from app.infrastructure.database.lease import DatabaseInUseError
from app.infrastructure.repositories.advice_runs import SqlAlchemyAdviceRunRepository
from app.infrastructure.repositories.organizations import SqlAlchemyOrganizationRepository
from app.main import create_app, lifespan
from tests.fakes import FakeDataSource


def _lease_file(db: Path) -> Path:
    return db.with_name(f"{db.name}.lease")


def _hold_foreign_lease(db: Path) -> None:
    """A live lease of another process: the Compose container, seen just now."""
    _lease_file(db).write_text(
        json.dumps({"token": "other", "host": "docker-abc", "pid": 1, "heartbeat": time.time()})
    )


async def test_lifespan_refuses_a_database_another_process_holds(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    db = tmp_path / "lifespan.db"
    _hold_foreign_lease(db)
    settings_env(database_url=f"sqlite+aiosqlite:///{db}")
    with pytest.raises(DatabaseInUseError):
        async with lifespan(create_app()):
            pass
    assert not db.exists()


async def test_lifespan_releases_its_lease_on_shutdown(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    db = tmp_path / "lifespan.db"
    settings_env(database_url=f"sqlite+aiosqlite:///{db}")
    with mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0):
        async with lifespan(create_app()):
            assert _lease_file(db).exists()
    assert not _lease_file(db).exists()


async def test_lifespan_releases_its_lease_when_shutdown_fails(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    db = tmp_path / "lifespan.db"
    settings_env(database_url=f"sqlite+aiosqlite:///{db}")
    real_dispose = AsyncEngine.dispose

    async def dispose_then_fail(self: AsyncEngine, close: bool = True) -> None:
        # Fail the last shutdown step after its real work, so no connection leaks.
        await real_dispose(self, close)
        raise RuntimeError("boom")

    with (
        mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0),
        mock.patch.object(AsyncEngine, "dispose", dispose_then_fail),
        pytest.raises(RuntimeError, match="boom"),
    ):
        async with lifespan(create_app()):
            pass
    assert not _lease_file(db).exists()


async def test_lifespan_disposes_the_engine_on_shutdown(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    settings_env(database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db")
    app = create_app()
    with mock.patch.object(AsyncEngine, "dispose", autospec=True) as dispose:
        async with lifespan(app):
            pass
    dispose.assert_awaited_once()


async def test_lifespan_starts_auto_sync_and_stops_it_on_shutdown(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    settings_env(database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db")
    app = create_app()
    with mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0):
        async with lifespan(app):
            runner = app.state.auto_sync_runner
            assert isinstance(runner, AutoSyncRunner)
            assert runner.running
        assert not runner.running


async def test_lifespan_cancels_a_running_sync_job(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    settings_env(database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db")
    app = create_app()
    entered = asyncio.Event()

    class BlockingSource(FakeDataSource):
        async def fetch_teams(self) -> list[SourceTeam]:
            entered.set()
            await asyncio.Event().wait()
            return []

    with mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0):
        async with lifespan(app):
            engine = app.state.sessionmaker.kw["bind"]
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            org = Organization(name="Acme")
            async with app.state.sessionmaker() as session:
                await SqlAlchemyOrganizationRepository(session).add(org)
                await session.commit()
            jobs = app.state.sync_job_runner
            assert isinstance(jobs, SyncJobRunner)
            job = jobs.start(
                SyncJobRequest(org.id, "organization", "manual", source=TrackerSource.LINEAR),
                BlockingSource(),
            )
            task = jobs._task
            assert task is not None
            await asyncio.wait_for(entered.wait(), 5)
        assert job.state == "running"  # cancelled: no finish written
        assert task.cancelled()


async def test_lifespan_auto_sync_and_routes_share_one_sync_job_runner(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    # One lock for every sync: a route's job runner is the one auto sync defers to.
    settings_env(database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db")
    app = create_app()
    with mock.patch.object(AutoSyncRunner, "start", autospec=True):
        async with lifespan(app):
            jobs = get_sync_job_runner(Request({"type": "http", "app": app}))
            async with jobs.lock:
                # Skips without touching the (unmigrated) DB: it sees the lock.
                assert await app.state.auto_sync_runner.tick() == 0


async def test_lifespan_fails_runs_left_running(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    url = f"sqlite+aiosqlite:///{tmp_path}/lifespan.db"
    settings_env(database_url=url)
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    seed = async_sessionmaker(engine, expire_on_commit=False)
    run = AdviceRun(persona=Persona.AGILE_COACH, params=run_params(window_days=30), team_id=uuid4())
    async with seed() as session:
        await SqlAlchemyAdviceRunRepository(session).add(run)
        await session.commit()
    await engine.dispose()
    app = create_app()

    async def stored() -> AdviceRun:
        async with app.state.sessionmaker() as session:
            current = await advice_run_service_for(session).latest(
                team_id=run.team_id, project_id=None, persona=run.persona, params=run.params
            )
        assert current is not None
        return current

    with mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0):
        async with lifespan(app):
            current = await stored()
            for _ in range(500):
                if current.status is not RunStatus.RUNNING:
                    break
                await asyncio.sleep(0.01)
                current = await stored()
    assert current.status is RunStatus.FAILED
    assert current.error == INTERRUPTED


async def test_lifespan_creates_the_key_file_before_any_request(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    key_file = tmp_path / "keys" / "atlas.key"
    settings_env(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db", secret_key_file=str(key_file)
    )
    app = create_app()
    with mock.patch.object(AutoSyncRunner, "start", autospec=True):
        async with lifespan(app):
            assert key_file.stat().st_mode & 0o777 == 0o600


async def test_lifespan_fails_on_a_corrupt_key_file(
    settings_env: Callable[..., None], tmp_path: Path
) -> None:
    key_file = tmp_path / "atlas.key"
    key_file.write_bytes(b"not a key")
    settings_env(
        database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db", secret_key_file=str(key_file)
    )
    app = create_app()
    with pytest.raises(RuntimeError, match=re.escape(str(key_file))):
        async with lifespan(app):
            pass


async def test_lifespan_warns_once_about_ignored_env_keys(
    settings_env: Callable[..., None],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.chdir(tmp_path)  # this .env, not the developer's
    (tmp_path / ".env").write_text("ATLAS_GITHUB_OWNER=acme-owner\nATLAS_LINEAR_API_KEY=\n")
    monkeypatch.setenv("ATLAS_OPENROUTER_API_KEY", "sk-or-secret")
    settings_env(database_url=f"sqlite+aiosqlite:///{tmp_path}/lifespan.db")
    app = create_app()
    with (
        mock.patch.object(AutoSyncRunner, "start", autospec=True),
        caplog.at_level(logging.WARNING),
    ):
        async with lifespan(app):
            pass
    warnings = [r.getMessage() for r in caplog.records if "Ignored settings" in r.getMessage()]
    assert len(warnings) == 1
    assert "ATLAS_GITHUB_OWNER" in warnings[0]
    assert "ATLAS_OPENROUTER_API_KEY" in warnings[0]
    assert "ATLAS_LINEAR_API_KEY" not in warnings[0]  # empty: nothing to ignore
    assert "Connectors page" in warnings[0]
    assert "acme-owner" not in caplog.text
    assert "sk-or-secret" not in caplog.text
