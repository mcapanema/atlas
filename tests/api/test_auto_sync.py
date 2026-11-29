import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, time
from unittest import mock
from uuid import UUID

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.auto_sync import AutoSyncRunner
from app.api.deps import NO_TRACKER, tracker_data_source
from app.api.recompute import RecomputeRunner
from app.api.sync_jobs import SyncJobRunner
from app.application.sync_schedules.service import SyncScheduleService
from app.domain._time import utcnow
from app.domain.credentials.entities import Credential, Integration
from app.domain.organizations.entities import Organization
from app.domain.sync.port import CodeHostSource, DatadogSource, DataSourceError, DeliveryDataSource
from app.domain.sync.source import SourceCodebase, SourceTeam
from app.domain.sync_schedules.entities import SyncRun, SyncSchedule
from app.domain.teams.entities import TrackerSource
from app.infrastructure.repositories.organizations import SqlAlchemyOrganizationRepository
from app.infrastructure.repositories.sync_schedules import SqlAlchemySyncScheduleRepository
from app.infrastructure.repositories.teams import SqlAlchemyTeamRepository
from tests.api.helpers import remove_credential, store_credential
from tests.fakes import FakeDataSource, InMemoryCodeHostSource, InMemoryDatadogSource

LONG_AGO = datetime(2020, 1, 1, tzinfo=UTC)


def _auto(  # noqa: PLR0913 — one keyword per injectable test factory
    sessionmaker: async_sessionmaker[AsyncSession],
    source_factory: Callable[[], DeliveryDataSource | None],
    *,
    recompute: RecomputeRunner | None = None,
    tick_seconds: float = 60.0,
    code_source_factory: Callable[[], CodeHostSource | None] = lambda: None,
    datadog_source_factory: Callable[[], DatadogSource | None] = lambda: None,
    jira_source_factory: Callable[[], DeliveryDataSource | None] = lambda: None,
    session_source: Callable[[AsyncSession, TrackerSource], Awaitable[DeliveryDataSource | None]]
    | None = None,
) -> AutoSyncRunner:
    """The runner on zero-arg test factories (Linear, Jira), or on `session_source` when given."""

    async def source(_session: AsyncSession, tracker: TrackerSource) -> DeliveryDataSource | None:
        return source_factory() if tracker is TrackerSource.LINEAR else jira_source_factory()

    async def code_source(_session: AsyncSession) -> CodeHostSource | None:
        return code_source_factory()

    async def datadog_source(_session: AsyncSession) -> DatadogSource | None:
        return datadog_source_factory()

    jobs = SyncJobRunner(sessionmaker, recompute=recompute or RecomputeRunner(sessionmaker))
    return AutoSyncRunner(
        sessionmaker,
        session_source or source,
        jobs=jobs,
        code_source_factory=code_source,
        datadog_source_factory=datadog_source,
        tick_seconds=tick_seconds,
    )


def _job_kinds(runner: AutoSyncRunner) -> list[str]:
    return [job.request.kind for job in runner._jobs._jobs.values()]


class _FailingCodeSource(InMemoryCodeHostSource):
    async def fetch_codebases(self) -> list[SourceCodebase]:
        raise DataSourceError("github down")


def _source() -> FakeDataSource:
    return FakeDataSource(teams=[SourceTeam(external_id="lt1", name="Platform")])


class _FailingSource(FakeDataSource):
    async def fetch_teams(self) -> list[SourceTeam]:
        raise DataSourceError("boom")


async def _seed(
    sessionmaker: async_sessionmaker[AsyncSession],
    *,
    enabled: bool = True,
    updated_at: datetime = LONG_AGO,
) -> UUID:
    """An organization whose schedule has a slot every 15 min, all day, every day."""
    org = Organization(name="Acme")
    async with sessionmaker() as session:
        await SqlAlchemyOrganizationRepository(session).add(org)
        await SqlAlchemySyncScheduleRepository(session).save(
            SyncSchedule(
                organization_id=org.id,
                enabled=enabled,
                days=frozenset(range(1, 8)),
                window_start=time(0, 0),
                window_end=time(23, 45),
                interval_minutes=15,
                timezone="UTC",
                updated_at=updated_at,
            )
        )
        await session.commit()
    return org.id


async def _last_run(
    sessionmaker: async_sessionmaker[AsyncSession], organization_id: UUID
) -> SyncRun | None:
    async with sessionmaker() as session:
        schedule = await SqlAlchemySyncScheduleRepository(session).get(organization_id)
    assert schedule is not None
    return schedule.last_run


async def test_tick_syncs_a_due_organization_and_records_success(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source)

    assert await runner.tick() == 1

    async with sessionmaker() as session:
        teams = await SqlAlchemyTeamRepository(session).list()
    assert [(team.name, team.organization_id) for team in teams] == [("Platform", org_id)]
    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error is None
    assert await runner.tick() == 0  # the slot is consumed


async def test_tick_records_failure_and_does_not_retry_the_slot(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _FailingSource)

    assert await runner.tick() == 1

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == "Linear: boom"
    assert await runner.tick() == 0


async def test_tick_logs_a_data_source_error_without_traceback(
    sessionmaker: async_sessionmaker[AsyncSession], caplog: pytest.LogCaptureFixture
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _FailingSource)

    with caplog.at_level(logging.WARNING, logger="app.api.sync_jobs"):
        await runner.tick()

    [record] = [r for r in caplog.records if r.name == "app.api.sync_jobs"]
    assert record.levelno == logging.WARNING
    assert record.exc_info is None
    assert str(org_id) in record.getMessage()
    assert "boom" in record.getMessage()


class _BuggySource(FakeDataSource):
    async def fetch_teams(self) -> list[SourceTeam]:
        raise RuntimeError("bug")


async def test_tick_logs_an_unexpected_error_with_traceback(
    sessionmaker: async_sessionmaker[AsyncSession], caplog: pytest.LogCaptureFixture
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _BuggySource)

    with caplog.at_level(logging.WARNING, logger="app.api.sync_jobs"):
        await runner.tick()

    [record] = [r for r in caplog.records if r.name == "app.api.sync_jobs"]
    assert record.levelno == logging.ERROR
    assert record.exc_info is not None
    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == "Linear: bug"


async def test_tick_records_unconfigured_connector(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, lambda: None)

    assert await runner.tick() == 1

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == NO_TRACKER
    assert await runner.tick() == 0


def _jira_source() -> FakeDataSource:
    return FakeDataSource(
        teams=[SourceTeam(external_id="jt1", name="Mobile")], source=TrackerSource.JIRA
    )


class _FailingJiraSource(FakeDataSource):
    async def fetch_teams(self) -> list[SourceTeam]:
        raise DataSourceError("jira down")


async def test_auto_sync_runs_each_configured_tracker(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source, jira_source_factory=_jira_source)

    assert await runner.tick() == 1

    async with sessionmaker() as session:
        teams = await SqlAlchemyTeamRepository(session).list()
    assert sorted(team.name for team in teams) == ["Mobile", "Platform"]
    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error is None


async def test_auto_sync_runs_linear_when_jira_fails(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    code = InMemoryCodeHostSource()
    runner = _auto(
        sessionmaker,
        _source,
        jira_source_factory=lambda: _FailingJiraSource(source=TrackerSource.JIRA),
        code_source_factory=lambda: code,
    )

    assert await runner.tick() == 1

    async with sessionmaker() as session:
        teams = await SqlAlchemyTeamRepository(session).list()
    assert [team.name for team in teams] == ["Platform"]
    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == "Jira: jira down"
    assert "code" in _job_kinds(runner)


async def test_auto_sync_runs_linear_when_jira_source_raises(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)

    def broken() -> DeliveryDataSource:
        raise ValueError("bad site")

    runner = _auto(
        sessionmaker,
        _source,
        jira_source_factory=broken,
        code_source_factory=InMemoryCodeHostSource,
    )

    assert await runner.tick() == 1

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == "Jira: bad site"
    assert _job_kinds(runner) == ["organization", "code"]


async def test_auto_sync_without_trackers_records_no_tracker(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, lambda: None, code_source_factory=InMemoryCodeHostSource)

    assert await runner.tick() == 1

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == NO_TRACKER
    assert "code" not in _job_kinds(runner)


async def test_auto_sync_reads_the_key_on_every_tick(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    await store_credential(sessionmaker, Credential(Integration.LINEAR, "lin_api_x"))
    runner = _auto(sessionmaker, lambda: None, session_source=tracker_data_source)
    await remove_credential(sessionmaker, Integration.LINEAR)  # removed after the runner was built

    assert await runner.tick() == 1

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error == NO_TRACKER


async def test_tick_skips_disabled_and_just_saved_schedules(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker, enabled=False)
    await _seed(sessionmaker, updated_at=utcnow())  # latest slot predates the save
    runner = _auto(sessionmaker, _source)

    assert await runner.tick() == 0


async def test_tick_skips_while_a_sync_holds_the_lock(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source)

    async with runner._jobs.lock:  # a manual sync is running
        assert await runner.tick() == 0
    assert await _last_run(sessionmaker, org_id) is None  # slot still pending

    assert await runner.tick() == 1


async def test_start_ticks_at_once_so_a_missed_slot_catches_up(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    runner = _auto(sessionmaker, _source, tick_seconds=3600)
    with mock.patch.object(AutoSyncRunner, "tick", autospec=True, return_value=0) as tick:
        runner.start()
        await asyncio.sleep(0)

        tick.assert_awaited_once()
        assert runner.running
        await runner.close()

    assert not runner.running


async def test_loop_survives_a_failing_tick(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    runner = _auto(sessionmaker, _source, tick_seconds=0)
    with mock.patch.object(
        AutoSyncRunner, "tick", autospec=True, side_effect=[RuntimeError("db down"), 0, 0, 0]
    ) as tick:
        runner.start()
        for _ in range(5):
            await asyncio.sleep(0)
        await runner.close()

    assert tick.await_count >= 2


async def test_a_failed_record_does_not_rerun_the_slot(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)
    fetches: list[None] = []

    class CountingSource(FakeDataSource):
        async def fetch_teams(self) -> list[SourceTeam]:
            fetches.append(None)
            return await super().fetch_teams()

    runner = _auto(sessionmaker, CountingSource)
    with mock.patch.object(
        SyncScheduleService,
        "record_run",
        autospec=True,
        side_effect=RuntimeError("database is locked"),
    ):
        assert await runner.tick() == 1  # the record failed; the tick still returns
        assert await runner.tick() == 0  # same slot: not synced again

    assert len(fetches) == 1


async def test_sync_runs_with_the_recompute_runner_paused(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    # A history recompute holds SQLite's write lock while it rewrites a scope;
    # a sync that writes beside it fails with "database is locked".
    await _seed(sessionmaker)
    recompute = RecomputeRunner(sessionmaker)
    paused: list[bool] = []

    class Probe(FakeDataSource):
        async def fetch_teams(self) -> list[SourceTeam]:
            paused.append(recompute._lock.locked())  # held for a paused() body
            return await super().fetch_teams()

    runner = _auto(sessionmaker, Probe, recompute=recompute)

    assert await runner.tick() == 1
    assert paused == [True]
    assert not recompute._lock.locked()


async def test_tick_runs_code_sync_after_linear_sync(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source, code_source_factory=InMemoryCodeHostSource)

    assert await runner.tick() == 1

    assert _job_kinds(runner) == ["organization", "code"]


async def test_tick_skips_code_sync_when_github_unconfigured(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)

    async def source(_session: AsyncSession, tracker: TrackerSource) -> DeliveryDataSource | None:
        return _source() if tracker is TrackerSource.LINEAR else None

    # No code_source_factory: the runner's default is "GitHub unconfigured".
    runner = AutoSyncRunner(
        sessionmaker,
        source,
        jobs=SyncJobRunner(sessionmaker, recompute=RecomputeRunner(sessionmaker)),
    )

    await runner.tick()

    assert _job_kinds(runner) == ["organization"]


async def test_tick_skips_code_sync_after_failed_linear_sync(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)
    runner = _auto(sessionmaker, _FailingSource, code_source_factory=InMemoryCodeHostSource)

    await runner.tick()

    assert _job_kinds(runner) == ["organization"]


class _FailingDatadogSource(InMemoryDatadogSource):
    async def fetch_codebases(self) -> list[SourceCodebase]:
        raise DataSourceError("datadog down")


async def test_auto_sync_runs_datadog_after_github_and_a_failure_only_logs(
    sessionmaker: async_sessionmaker[AsyncSession], caplog: pytest.LogCaptureFixture
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(
        sessionmaker,
        _source,
        code_source_factory=_FailingCodeSource,
        datadog_source_factory=_FailingDatadogSource,
    )

    with caplog.at_level(logging.WARNING):
        await runner.tick()

    # A GitHub failure does not skip Datadog; a Datadog failure only logs.
    assert _job_kinds(runner) == ["organization", "code", "datadog"]
    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error is None
    assert any("datadog down" in r.getMessage() for r in caplog.records)


async def test_auto_sync_skips_datadog_after_a_failed_linear_sync(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)
    runner = _auto(sessionmaker, _FailingSource, datadog_source_factory=InMemoryDatadogSource)

    await runner.tick()

    assert _job_kinds(runner) == ["organization"]


async def test_auto_sync_skips_datadog_when_unconfigured(
    sessionmaker: async_sessionmaker[AsyncSession],
) -> None:
    await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source)

    await runner.tick()

    assert _job_kinds(runner) == ["organization"]


async def test_failed_code_sync_does_not_fail_the_recorded_run(
    sessionmaker: async_sessionmaker[AsyncSession], caplog: pytest.LogCaptureFixture
) -> None:
    org_id = await _seed(sessionmaker)
    runner = _auto(sessionmaker, _source, code_source_factory=_FailingCodeSource)

    with caplog.at_level(logging.WARNING):
        await runner.tick()

    run = await _last_run(sessionmaker, org_id)
    assert run is not None
    assert run.error is None
    assert any("github down" in r.getMessage() for r in caplog.records)
