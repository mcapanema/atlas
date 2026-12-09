from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.application.metric_rules.resolver import MetricRulesResolver
from app.application.metrics.service import MetricsService
from app.application.scope import ScopeSamples
from app.domain.events.entities import Event, EventType
from app.domain.metric_rules.entities import RuleOverrides
from app.domain.metrics.samples import derive_flow_sample
from app.domain.projects.entities import Project
from app.domain.teams.entities import Team
from app.domain.work_items.entities import StateType, WorkItem, WorkItemType
from tests.fakes import (
    InMemoryEventRepository,
    InMemoryMetricRuleOverridesRepository,
    InMemoryProjectRepository,
    InMemoryTeamRepository,
    InMemoryWorkItemRepository,
)

NOW = datetime(2026, 7, 10, tzinfo=UTC)
ORG = uuid4()


def _calendar_days(team: Team) -> MetricRulesResolver:
    """Rules measuring on all seven days, for tests whose durations span a weekend."""
    seven_days = RuleOverrides(
        organization_id=ORG, overrides={"working_days": [1, 2, 3, 4, 5, 6, 7]}
    )
    return MetricRulesResolver(
        InMemoryMetricRuleOverridesRepository([seven_days]),
        InMemoryTeamRepository([team]),
        InMemoryProjectRepository(),
    )


def _item(team_id: UUID) -> WorkItem:
    return WorkItem(team_id=team_id, title="Item")


def _event(item: WorkItem, type_: EventType, days_ago: int) -> Event:
    return Event(work_item_id=item.id, type=type_, occurred_at=NOW - timedelta(days=days_ago))


async def test_team_metrics_across_completed_and_in_progress_items() -> None:
    team = Team(organization_id=ORG, name="Platform")
    team_id = team.id
    done, doing = _item(team_id), _item(team_id)
    service = MetricsService(
        InMemoryWorkItemRepository([done, doing]),
        InMemoryEventRepository(
            [
                _event(done, EventType.CREATED, 10),
                _event(done, EventType.STARTED, 8),
                _event(done, EventType.COMPLETED, 2),
                _event(doing, EventType.CREATED, 5),
                _event(doing, EventType.STARTED, 4),
            ]
        ),
        _calendar_days(team),
    )

    metrics = await service.get_flow_metrics(team_id=team_id, now=NOW)

    assert metrics.completed == 1
    assert metrics.wip == 1
    assert metrics.lead_time is not None
    assert metrics.lead_time.p50 == timedelta(days=8)
    assert metrics.cycle_time is not None
    assert metrics.cycle_time.p50 == timedelta(days=6)
    assert metrics.flow_efficiency == 1.0


async def test_state_times_load_the_team_scope() -> None:
    team = Team(organization_id=ORG, name="Platform")
    item = _item(team.id)
    moves = [
        ("Todo", "In Progress", EventType.STARTED, 6),
        ("In Progress", "Done", EventType.COMPLETED, 2),
    ]
    service = MetricsService(
        InMemoryWorkItemRepository([item]),
        InMemoryEventRepository(
            [
                Event(
                    work_item_id=item.id,
                    type=type_,
                    occurred_at=NOW - timedelta(days=days_ago),
                    from_state=from_state,
                    to_state=to_state,
                )
                for from_state, to_state, type_, days_ago in moves
            ]
        ),
        _calendar_days(team),
    )

    result = await service.get_state_times(team_id=team.id, now=NOW)

    assert result.window_end == NOW
    assert result.measured == 1
    assert [(s.state, s.total) for s in result.states] == [("In Progress", timedelta(days=4))]


def _reviewed(item: WorkItem) -> list[Event]:
    """Started into In Review 6 days ago, completed 2 days ago."""
    return [
        Event(
            work_item_id=item.id,
            type=type_,
            occurred_at=NOW - timedelta(days=days_ago),
            from_state=from_state,
            to_state=to_state,
        )
        for from_state, to_state, type_, days_ago in (
            ("Todo", "In Review", EventType.STARTED, 6),
            ("In Review", "Done", EventType.COMPLETED, 2),
        )
    ]


async def _project_state_times(
    item_teams: list[Team], known: list[Team] | None
) -> list[tuple[str | None, str]]:
    """(team, state) rows of a project whose items belong to `item_teams`."""
    project_id = uuid4()
    items = [WorkItem(team_id=t.id, title="Item", project_id=project_id) for t in item_teams]
    service = MetricsService(
        InMemoryWorkItemRepository(items),
        InMemoryEventRepository([e for item in items for e in _reviewed(item)]),
        teams=InMemoryTeamRepository(known) if known is not None else None,
    )
    result = await service.get_state_times(project_id=project_id, now=NOW)
    return sorted(((s.team, s.state) for s in result.states), key=str)


async def test_state_times_split_a_multi_team_project_by_team() -> None:
    platform = Team(organization_id=ORG, name="Platform")
    growth = Team(organization_id=ORG, name="Growth")

    rows = await _project_state_times([platform, growth], [platform, growth])

    assert set(rows) == {("Platform", "In Review"), ("Growth", "In Review")}


async def test_state_times_of_a_single_team_project_have_no_team() -> None:
    platform = Team(organization_id=ORG, name="Platform")

    rows = await _project_state_times([platform, platform], [platform])

    assert rows == [(None, "In Review")]


async def test_state_times_label_a_missing_team_by_its_id() -> None:
    platform = Team(organization_id=ORG, name="Platform")
    growth = Team(organization_id=ORG, name="Growth")

    rows = await _project_state_times([platform, growth], [platform])

    assert set(rows) == {("Platform", "In Review"), (str(growth.id), "In Review")}


async def test_state_times_keep_same_named_teams_apart() -> None:
    a = Team(organization_id=ORG, name="Platform")
    b = Team(organization_id=ORG, name="Platform")
    c = Team(organization_id=ORG, name="Growth")

    rows = await _project_state_times([a, b, c], [a, b, c])

    assert set(rows) == {
        (f"Platform ({str(a.id)[:8]})", "In Review"),
        (f"Platform ({str(b.id)[:8]})", "In Review"),
        ("Growth", "In Review"),
    }


async def test_state_times_label_one_team_once_across_its_items() -> None:
    platform = Team(organization_id=ORG, name="Platform")
    growth = Team(organization_id=ORG, name="Growth")

    rows = await _project_state_times([platform, platform, growth], [platform, growth])

    assert set(rows) == {("Platform", "In Review"), ("Growth", "In Review")}


async def test_state_times_without_a_team_repository_have_no_team() -> None:
    platform = Team(organization_id=ORG, name="Platform")
    growth = Team(organization_id=ORG, name="Growth")

    rows = await _project_state_times([platform, growth], None)

    assert rows == [(None, "In Review")]


async def test_team_metrics_scope_to_the_requested_team() -> None:
    other_teams_item = _item(uuid4())
    service = MetricsService(
        InMemoryWorkItemRepository([other_teams_item]),
        InMemoryEventRepository(
            [
                _event(other_teams_item, EventType.CREATED, 10),
                _event(other_teams_item, EventType.COMPLETED, 2),
            ]
        ),
    )

    metrics = await service.get_flow_metrics(team_id=uuid4(), now=NOW)

    assert metrics.completed == 0
    assert metrics.wip == 0
    assert metrics.lead_time is None


async def test_window_days_is_forwarded() -> None:
    team_id = uuid4()
    done = _item(team_id)
    service = MetricsService(
        InMemoryWorkItemRepository([done]),
        InMemoryEventRepository(
            [
                _event(done, EventType.CREATED, 60),
                _event(done, EventType.COMPLETED, 45),
            ]
        ),
    )

    narrow = await service.get_flow_metrics(team_id=team_id, window_days=30, now=NOW)
    wide = await service.get_flow_metrics(team_id=team_id, window_days=90, now=NOW)

    assert narrow.completed == 0
    assert wide.completed == 1


async def test_metrics_scoped_by_project() -> None:
    team_id = uuid4()
    project_id = uuid4()
    in_project = WorkItem(team_id=team_id, title="In project", project_id=project_id)
    outside = WorkItem(team_id=team_id, title="Outside")
    events = [
        Event(
            work_item_id=in_project.id,
            type=EventType.CREATED,
            occurred_at=NOW - timedelta(days=2),
        ),
        Event(
            work_item_id=in_project.id,
            type=EventType.COMPLETED,
            occurred_at=NOW - timedelta(days=1),
        ),
        Event(
            work_item_id=outside.id,
            type=EventType.CREATED,
            occurred_at=NOW - timedelta(days=2),
        ),
        Event(
            work_item_id=outside.id,
            type=EventType.COMPLETED,
            occurred_at=NOW - timedelta(days=1),
        ),
    ]
    service = MetricsService(
        InMemoryWorkItemRepository([in_project, outside]),
        InMemoryEventRepository(events),
    )

    metrics = await service.get_flow_metrics(project_id=project_id, now=NOW)

    assert metrics.completed == 1


async def test_flow_history_for_team() -> None:
    team_id = uuid4()
    item = WorkItem(team_id=team_id, title="Ship")
    events = [
        Event(
            work_item_id=item.id,
            type=EventType.CREATED,
            occurred_at=NOW - timedelta(days=5),
        ),
        Event(
            work_item_id=item.id,
            type=EventType.COMPLETED,
            occurred_at=NOW - timedelta(days=1),
        ),
    ]
    service = MetricsService(InMemoryWorkItemRepository([item]), InMemoryEventRepository(events))

    history = await service.get_flow_history(team_id=team_id, window_days=14, now=NOW)

    assert history.window_end == NOW
    assert len(history.days) == 15
    assert history.days[-1].done == 1
    assert sum(b.completed for b in history.buckets) == 1


async def test_lead_time_distribution_for_team() -> None:
    team = Team(organization_id=ORG, name="Platform")
    team_id = team.id
    done = _item(team_id)
    service = MetricsService(
        InMemoryWorkItemRepository([done]),
        InMemoryEventRepository(
            [
                _event(done, EventType.CREATED, 10),
                _event(done, EventType.COMPLETED, 2),
            ]
        ),
        _calendar_days(team),
    )

    dist = await service.get_lead_time_distribution(team_id=team_id, now=NOW)

    assert dist.window_end == NOW
    assert sum(b.count for b in dist.bins) == 1
    assert dist.bins[8].count == 1  # 8-day lead time


async def test_precomputed_scope_skips_repository_loading() -> None:
    # Repositories are empty — if the result reflects the passed-in scope,
    # the service used it instead of loading.
    service = MetricsService(InMemoryWorkItemRepository([]), InMemoryEventRepository([]))
    item = _item(uuid4())
    stream = [_event(item, EventType.CREATED, 10), _event(item, EventType.COMPLETED, 2)]
    sample = derive_flow_sample(stream)
    assert sample is not None
    scope = ScopeSamples(streams=[stream], samples=[sample], item_count=1)

    metrics = await service.get_flow_metrics(now=NOW, scope=scope)
    history = await service.get_flow_history(now=NOW, scope=scope)
    distribution = await service.get_lead_time_distribution(now=NOW, scope=scope)

    assert metrics.completed == 1
    assert sum(b.completed for b in history.buckets) == 1
    assert sum(b.count for b in distribution.bins) == 1


async def test_aging_wip_lists_in_progress_items_oldest_first() -> None:
    team = Team(organization_id=ORG, name="Platform")
    team_id = team.id
    old, young, done = _item(team_id), _item(team_id), _item(team_id)
    service = MetricsService(
        InMemoryWorkItemRepository([old, young, done]),
        InMemoryEventRepository(
            [
                _event(old, EventType.CREATED, 12),
                _event(old, EventType.STARTED, 10),
                _event(young, EventType.CREATED, 3),
                _event(young, EventType.STARTED, 2),
                _event(done, EventType.CREATED, 9),
                _event(done, EventType.STARTED, 8),
                _event(done, EventType.COMPLETED, 1),
            ]
        ),
        _calendar_days(team),
    )

    aging = await service.get_aging_wip(team_id=team_id, now=NOW)

    assert [a.work_item_id for a in aging.items] == [old.id, young.id]
    assert aging.items[0].age == timedelta(days=10)
    assert aging.cycle_time_percentile == timedelta(days=7)
    assert aging.items[0].over_percentile is True
    assert aging.items[1].over_percentile is False


async def test_delivery_health_for_team() -> None:
    team_id = uuid4()
    # Five of each: the built-in health_min_sample floor.
    done = [_item(team_id) for _ in range(5)]
    doing = [_item(team_id) for _ in range(5)]
    events = [
        *(
            event
            for item in done
            for event in (
                _event(item, EventType.CREATED, 10),
                _event(item, EventType.STARTED, 8),
                _event(item, EventType.COMPLETED, 2),
            )
        ),
        *(
            event
            for item in doing
            for event in (_event(item, EventType.CREATED, 5), _event(item, EventType.STARTED, 4))
        ),
    ]
    service = MetricsService(
        InMemoryWorkItemRepository([*done, *doing]), InMemoryEventRepository(events)
    )

    health = await service.get_delivery_health(team_id=team_id, now=NOW)

    assert health.score is not None
    assert health.band in ("healthy", "warning", "critical")
    assert any(c.name == "risk" for c in health.components)


async def test_items_created_in_a_blocked_state_that_never_moved_count_as_blocked() -> None:
    # Linear stamps CREATED+STARTED at creation with no state names; only the
    # stored state says these items have sat in "Blocked" all along.
    team_id = uuid4()
    stuck = [WorkItem(team_id=team_id, title="Item", state="Blocked") for _ in range(5)]
    events = [
        event
        for item in stuck
        for event in (_event(item, EventType.CREATED, 1), _event(item, EventType.STARTED, 1))
    ]
    service = MetricsService(InMemoryWorkItemRepository(stuck), InMemoryEventRepository(events))

    health = await service.get_delivery_health(team_id=team_id, now=NOW)

    risk = next(c for c in health.components if c.name == "risk")
    assert risk.reason.startswith("5 of 5")


async def test_history_is_dated_by_the_scope_teams_last_sync() -> None:
    # An eventless scope isolates the stamp: Event.recorded_at defaults to
    # the real clock, which would win the max() against a NOW-relative stamp.
    synced = NOW - timedelta(hours=1)
    team = Team(organization_id=uuid4(), name="Platform", last_synced_at=synced)
    project = Project(team_id=team.id, name="Launch")
    service = MetricsService(
        InMemoryWorkItemRepository([]),
        InMemoryEventRepository([]),
        teams=InMemoryTeamRepository([team]),
        projects=InMemoryProjectRepository([project]),
    )

    by_team = await service.get_flow_history(team_id=team.id, now=NOW)
    by_project = await service.get_flow_history(project_id=project.id, now=NOW)

    assert (by_team.data_as_of, by_project.data_as_of) == (synced, synced)


def _bug_service(
    team: Team, items: list[WorkItem], events: list[Event], *, team_overrides: dict[str, object]
) -> MetricsService:
    overrides = RuleOverrides(organization_id=ORG, team_id=team.id, overrides=team_overrides)
    return MetricsService(
        InMemoryWorkItemRepository(items),
        InMemoryEventRepository(events),
        MetricRulesResolver(
            InMemoryMetricRuleOverridesRepository([overrides]),
            InMemoryTeamRepository([team]),
            InMemoryProjectRepository(),
        ),
        teams=InMemoryTeamRepository([team]),
    )


async def test_bug_metrics_read_the_teams_type_labels() -> None:
    team = Team(organization_id=ORG, name="Platform")
    bug = WorkItem(team_id=team.id, title="Crash", labels=("Defeito",))
    service = _bug_service(
        team,
        [bug],
        [_event(bug, EventType.CREATED, 3)],
        team_overrides={"type_labels": [{"label": "defeito", "type": "bug"}]},
    )

    metrics = await service.get_bug_metrics(team_id=team.id, window_days=30, now=NOW)

    assert (metrics.state, metrics.created, metrics.bug_labels) == ("ok", 1, ("defeito",))


async def test_bug_metrics_are_dated_by_the_newest_event_or_the_last_sync() -> None:
    synced = NOW - timedelta(hours=5)
    team = Team(organization_id=ORG, name="Platform", last_synced_at=synced)
    bug = WorkItem(team_id=team.id, title="Crash", labels=("Bug",))

    def created(recorded_hours_ago: int) -> Event:
        return Event(
            work_item_id=bug.id,
            type=EventType.CREATED,
            occurred_at=NOW - timedelta(days=3),
            recorded_at=NOW - timedelta(hours=recorded_hours_ago),
        )

    by_event = await _bug_service(team, [bug], [created(1)], team_overrides={}).get_bug_metrics(
        team_id=team.id, window_days=30, now=NOW
    )
    by_sync = await _bug_service(team, [bug], [created(24)], team_overrides={}).get_bug_metrics(
        team_id=team.id, window_days=30, now=NOW
    )

    assert by_event.data_as_of == NOW - timedelta(hours=1)
    assert by_sync.data_as_of == synced


async def test_aging_wip_reads_the_effective_type() -> None:
    team = Team(organization_id=ORG, name="Platform")
    bug = WorkItem(team_id=team.id, title="Crash", labels=("Bug",))
    task = _item(team.id)
    events = [
        event
        for item in (bug, task)
        for event in (_event(item, EventType.CREATED, 5), _event(item, EventType.STARTED, 4))
    ]
    service = MetricsService(
        InMemoryWorkItemRepository([bug, task]), InMemoryEventRepository(events)
    )

    aging = await service.get_aging_wip(team_id=team.id, now=NOW)

    types = {a.work_item_id: a.type for a in aging.items}
    assert types == {bug.id: WorkItemType.BUG, task.id: WorkItemType.TASK}


async def test_wip_and_health_agree_with_aging_when_the_tracker_shows_an_item_done() -> None:
    # A lagging event stream: started in events, already Done in the tracker.
    team = Team(organization_id=ORG, name="Platform")
    doing = [_item(team.id) for _ in range(5)]
    lagging = WorkItem(team_id=team.id, title="Done", state_type=StateType.COMPLETED)
    events = [
        event
        for item in [*doing, lagging]
        for event in (_event(item, EventType.CREATED, 5), _event(item, EventType.STARTED, 4))
    ]
    service = MetricsService(
        InMemoryWorkItemRepository([*doing, lagging]),
        InMemoryEventRepository(events),
        _calendar_days(team),
    )

    metrics = await service.get_flow_metrics(team_id=team.id, now=NOW)
    health = await service.get_delivery_health(team_id=team.id, now=NOW)
    aging = await service.get_aging_wip(team_id=team.id, now=NOW)

    assert metrics.wip == len(aging.items) == 5
    risk = next(c for c in health.components if c.name == "risk")
    assert "of 5 in-progress items" in risk.reason
