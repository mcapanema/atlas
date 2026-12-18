"""Shared in-memory test doubles for the domain repository ports.

One canonical fake per port. Service tests import from here instead of
re-declaring per file — naming/behavior drift between copies is how
Protocol/fake mismatches hide. Each fake accepts optional seed data and
stores entities in insertion order (dict keyed by id).
"""

from collections.abc import Collection, Mapping
from dataclasses import replace
from datetime import date, datetime, timedelta
from uuid import UUID

from app.domain.advisor.entities import AdviceFeedback, Persona, PersonaGuidance
from app.domain.advisor.runs import AdviceRun, RunStatus
from app.domain.auth.entities import AuthSession, McpToken, User
from app.domain.auth.repository import SetupAlreadyClaimedError
from app.domain.codebases.entities import (
    Codebase,
    CodebaseSource,
    Deployment,
    DeploymentStatus,
    PullRequest,
)
from app.domain.credentials.entities import Credential, Integration
from app.domain.events.entities import Event, EventType
from app.domain.incidents.entities import ServiceIncident
from app.domain.metric_rules.entities import DEFAULT_RULES, RecomputeStatus, RuleOverrides
from app.domain.organizations.entities import Organization
from app.domain.people.entities import Person
from app.domain.projects.entities import Project
from app.domain.snapshots.entities import ForecastSnapshot, MetricSnapshot
from app.domain.sync.source import (
    SourceCodebase,
    SourceDeployment,
    SourceIncident,
    SourceProject,
    SourcePullRequest,
    SourceTeam,
    SourceWorkItem,
)
from app.domain.sync_schedules.entities import SyncRun, SyncSchedule
from app.domain.teams.entities import Team, TrackerSource
from app.domain.work_items.entities import STATE_TYPE_ORDER, Iteration, StateType, WorkItem

# The default rules measuring on all seven days: for tests that assert
# durations across a weekend and aren't about the working calendar.
CALENDAR_DAYS = replace(DEFAULT_RULES, working_days=(1, 2, 3, 4, 5, 6, 7))


class InMemoryCredentialRepository:
    def __init__(self) -> None:
        self._credentials: dict[Integration, Credential] = {}

    async def get(self, integration: Integration) -> Credential | None:
        return self._credentials.get(integration)

    async def save(self, credential: Credential) -> None:
        self._credentials[credential.integration] = credential

    async def delete(self, integration: Integration) -> None:
        self._credentials.pop(integration, None)


class FakeCredentialVerifier:
    """Records what it was asked to verify; raises `error` when set."""

    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.verified: list[Credential] = []

    async def verify(self, credential: Credential) -> None:
        self.verified.append(credential)
        if self.error is not None:
            raise self.error


class InMemoryOrganizationRepository:
    def __init__(self, organizations: list[Organization] | None = None) -> None:
        self._orgs: dict[UUID, Organization] = {o.id: o for o in organizations or []}

    async def add(self, organization: Organization) -> None:
        self._orgs[organization.id] = organization

    async def list(self) -> list[Organization]:
        return list(self._orgs.values())

    async def get(self, organization_id: UUID) -> Organization | None:
        return self._orgs.get(organization_id)


class InMemoryUserRepository:
    def __init__(self, users: list[User] | None = None) -> None:
        self._users: dict[UUID, User] = {u.id: u for u in users or []}
        self._setup_claimed = False

    async def add(self, user: User) -> None:
        # Stand-in for the unique index on users.email.
        if any(u.email == user.email for u in self._users.values()):
            raise ValueError(f"email already taken: {user.email}")
        self._users[user.id] = user

    async def get(self, user_id: UUID) -> User | None:
        return self._users.get(user_id)

    async def get_by_email(self, email: str) -> User | None:
        return next((u for u in self._users.values() if u.email == email), None)

    async def list(self) -> list[User]:
        return sorted(self._users.values(), key=lambda u: u.created_at)

    async def count(self) -> int:
        return len(self._users)

    async def update(self, user: User) -> None:
        self._users[user.id] = user

    async def delete(self, user_id: UUID) -> None:
        # Does not cascade: services call sessions.delete_for_user first.
        self._users.pop(user_id, None)

    async def claim_setup(self, now: datetime) -> None:
        if self._setup_claimed:
            raise SetupAlreadyClaimedError("first-run setup is already done")
        self._setup_claimed = True


class InMemoryMcpTokenRepository:
    def __init__(self) -> None:
        self._tokens: dict[UUID, McpToken] = {}
        self.touches: list[tuple[UUID, datetime]] = []

    async def add(self, token: McpToken) -> None:
        self._tokens[token.id] = token

    async def get_by_hash(self, token_hash: str) -> McpToken | None:
        return next((t for t in self._tokens.values() if t.token_hash == token_hash), None)

    async def list_for_user(self, user_id: UUID) -> list[McpToken]:
        owned = [t for t in self._tokens.values() if t.user_id == user_id]
        return sorted(owned, key=lambda t: t.created_at, reverse=True)

    async def delete(self, token_id: UUID, user_id: UUID) -> bool:
        token = self._tokens.get(token_id)
        if token is None or token.user_id != user_id:
            return False
        del self._tokens[token_id]
        return True

    async def touch(self, token_id: UUID, when: datetime) -> None:
        self.touches.append((token_id, when))
        self._tokens[token_id].last_used_at = when


class InMemoryAuthSessionRepository:
    def __init__(self, sessions: list[AuthSession] | None = None) -> None:
        self._sessions: dict[str, AuthSession] = {s.token_hash: s for s in sessions or []}

    async def add(self, session: AuthSession) -> None:
        self._sessions[session.token_hash] = session

    async def get(self, token_hash: str) -> AuthSession | None:
        return self._sessions.get(token_hash)

    async def delete(self, token_hash: str) -> None:
        self._sessions.pop(token_hash, None)

    async def delete_for_user(self, user_id: UUID, keep_token_hash: str | None = None) -> None:
        self._sessions = {
            h: s for h, s in self._sessions.items() if s.user_id != user_id or h == keep_token_hash
        }

    async def delete_expired(self, now: datetime) -> None:
        self._sessions = {h: s for h, s in self._sessions.items() if s.expires_at > now}


class InMemoryTeamRepository:
    def __init__(self, teams: list[Team] | None = None) -> None:
        self._teams: dict[UUID, Team] = {t.id: t for t in teams or []}

    async def add(self, team: Team) -> None:
        self._teams[team.id] = team

    async def update(self, team: Team) -> None:
        self._teams[team.id] = team

    async def list(self) -> list[Team]:
        return list(self._teams.values())

    async def get(self, team_id: UUID) -> Team | None:
        return self._teams.get(team_id)

    async def get_by_external_id(self, external_id: str) -> Team | None:
        return next((t for t in self._teams.values() if t.external_id == external_id), None)

    async def mark_synced(self, team_ids: Collection[UUID], at: datetime) -> None:
        for team_id in team_ids:
            if (team := self._teams.get(team_id)) is not None:
                self._teams[team_id] = replace(team, last_synced_at=at)


class InMemoryPersonRepository:
    def __init__(self, people: list[Person] | None = None) -> None:
        self._people: dict[UUID, Person] = {p.id: p for p in people or []}

    async def add(self, person: Person) -> None:
        self._people[person.id] = person

    async def update(self, person: Person) -> None:
        self._people[person.id] = person

    async def get(self, person_id: UUID) -> Person | None:
        return self._people.get(person_id)

    async def list(self, organization_id: UUID | None = None) -> list[Person]:
        people = [p for p in self._people.values() if organization_id in (None, p.organization_id)]
        return sorted(people, key=lambda p: (p.shown_name.lower(), p.id))

    async def get_by_external_ids(self, external_ids: Collection[str]) -> dict[str, Person]:
        return {
            p.external_id: p for p in self._people.values() if p.external_id in set(external_ids)
        }


class InMemoryProjectRepository:
    def __init__(self, projects: list[Project] | None = None) -> None:
        self._projects: dict[UUID, Project] = {p.id: p for p in projects or []}

    async def add(self, project: Project) -> None:
        self._projects[project.id] = project

    async def update(self, project: Project) -> None:
        self._projects[project.id] = project

    async def list(self) -> list[Project]:
        return list(self._projects.values())

    async def get(self, project_id: UUID) -> Project | None:
        return self._projects.get(project_id)

    async def get_by_external_id(self, external_id: str) -> Project | None:
        return next((p for p in self._projects.values() if p.external_id == external_id), None)


class InMemoryWorkItemRepository:
    def __init__(self, items: list[WorkItem] | None = None) -> None:
        self._items: dict[UUID, WorkItem] = {i.id: i for i in items or []}

    async def add(self, work_item: WorkItem) -> None:
        self._items[work_item.id] = work_item

    async def update(self, work_item: WorkItem) -> None:
        self._items[work_item.id] = work_item

    async def delete(self, work_item_ids: list[UUID]) -> None:
        doomed = set(work_item_ids)
        for work_item_id in work_item_ids:
            self._items.pop(work_item_id, None)
        # Mirrors the adapter: children outlive a deleted parent.
        for item_id, item in list(self._items.items()):
            if item.parent_id in doomed:
                self._items[item_id] = replace(item, parent_id=None)

    async def get_by_keys(
        self, keys: list[str], *, team_ids: Collection[UUID]
    ) -> dict[str, WorkItem]:
        wanted = set(keys)
        return {
            item.key: item
            for item in self._items.values()
            if item.key in wanted and item.key and item.team_id in team_ids
        }

    # Must stay above `list` — that method shadows the `list` builtin for every
    # annotation below it in this class body, so `-> list[str]` would fail.
    async def list_states(
        self, *, team_id: UUID | None = None, project_id: UUID | None = None
    ) -> list[str]:
        items = await self.list(team_id=team_id, project_id=project_id)
        ranks: dict[str, int] = {}
        for item in items:
            rank = (
                STATE_TYPE_ORDER.index(item.state_type)
                if item.state_type
                else len(STATE_TYPE_ORDER)
            )
            ranks[item.state] = min(rank, ranks.get(item.state, rank))
        return sorted(ranks, key=lambda state: (ranks[state], state))

    async def list_labels(
        self, *, team_id: UUID | None = None, project_id: UUID | None = None
    ) -> list[str]:
        items = await self.list(team_id=team_id, project_id=project_id)
        return sorted({label for item in items for label in item.labels})

    async def list_children(
        self, parent_ids: Collection[UUID], also_ids: Collection[UUID]
    ) -> list[WorkItem]:
        parents, also = set(parent_ids), set(also_ids)
        return [
            item for item in self._items.values() if item.parent_id in parents or item.id in also
        ]

    async def team_ids_by_project(self) -> dict[UUID, frozenset[UUID]]:
        teams: dict[UUID, set[UUID]] = {}
        for item in self._items.values():
            if item.project_id is not None:
                teams.setdefault(item.project_id, set()).add(item.team_id)
        return {project_id: frozenset(ids) for project_id, ids in teams.items()}

    async def iterations_by_team(self, team_ids: Collection[UUID]) -> dict[UUID, list[Iteration]]:
        found: dict[UUID, set[Iteration]] = {}
        for item in self._items.values():
            if item.iteration is not None and item.team_id in team_ids:
                found.setdefault(item.team_id, set()).add(item.iteration)
        return {
            team_id: sorted(iterations, key=lambda i: (i.starts_at, i.external_id))
            for team_id, iterations in found.items()
        }

    async def list(
        self,
        *,
        team_id: UUID | None = None,
        project_id: UUID | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[WorkItem]:
        items = [
            item
            for item in self._items.values()
            if (team_id is None or item.team_id == team_id)
            and (project_id is None or item.project_id == project_id)
        ]
        items = items[offset:]
        return items if limit is None else items[:limit]

    async def count(self, *, team_id: UUID | None = None, project_id: UUID | None = None) -> int:
        return len(await self.list(team_id=team_id, project_id=project_id))

    async def get(self, work_item_id: UUID) -> WorkItem | None:
        return self._items.get(work_item_id)

    async def get_by_external_id(self, external_id: str) -> WorkItem | None:
        return next((i for i in self._items.values() if i.external_id == external_id), None)


def _untyped(event: Event) -> bool:
    """Still missing a state type: no to-type, or a from state without its type."""
    return event.to_state_type is None or (
        event.from_state is not None and event.from_state_type is None
    )


class InMemoryEventRepository:
    """Also counts lookup calls so sync tests can assert query batching."""

    def __init__(self, events: list[Event] | None = None) -> None:
        self._events: dict[UUID, Event] = {e.id: e for e in events or []}
        self.single_lookup_calls = 0
        self.batch_lookup_calls = 0
        self.completed_lookup_calls = 0

    async def add(self, event: Event) -> None:
        self._events[event.id] = event

    async def delete_for_work_items(self, work_item_ids: list[UUID]) -> None:
        doomed = set(work_item_ids)
        self._events = {
            event_id: event
            for event_id, event in self._events.items()
            if event.work_item_id not in doomed
        }

    async def delete_sourced_for_work_items(self, work_item_ids: list[UUID]) -> None:
        doomed = set(work_item_ids)
        self._events = {
            event_id: event
            for event_id, event in self._events.items()
            if event.work_item_id not in doomed or event.external_id is None
        }

    async def stored_move_ids(self, work_item_ids: list[UUID]) -> dict[UUID, set[str]]:
        wanted = set(work_item_ids)
        moves: dict[UUID, set[str]] = {}
        for event in self._events.values():
            is_move = event.to_state is not None or event.type is EventType.STOPPED
            if event.work_item_id in wanted and event.external_id is not None and is_move:
                moves.setdefault(event.work_item_id, set()).add(event.external_id)
        return moves

    async def delete_by_external_ids(self, external_ids: list[str]) -> int:
        doomed = set(external_ids)
        kept = {k: e for k, e in self._events.items() if e.external_id not in doomed}
        deleted = len(self._events) - len(kept)
        self._events = kept
        return deleted

    async def list_for_work_item(self, work_item_id: UUID) -> list[Event]:
        return sorted(
            (e for e in self._events.values() if e.work_item_id == work_item_id),
            key=lambda e: e.occurred_at,
        )

    async def list_for_work_items(
        self, work_item_ids: list[UUID], types: Collection[EventType] | None = None
    ) -> list[Event]:
        wanted = set(work_item_ids)
        return sorted(
            (
                e
                for e in self._events.values()
                if e.work_item_id in wanted and (types is None or e.type in types)
            ),
            key=lambda e: e.occurred_at,
        )

    async def parent_events_naming(self, parent_external_ids: list[str]) -> list[Event]:
        named = set(parent_external_ids)
        return sorted(
            (
                e
                for e in self._events.values()
                if e.type is EventType.PARENT_CHANGED and e.detail in named
            ),
            key=lambda e: e.occurred_at,
        )

    async def get_by_external_id(self, external_id: str) -> Event | None:
        self.single_lookup_calls += 1
        return next((e for e in self._events.values() if e.external_id == external_id), None)

    async def existing_external_ids(self, external_ids: list[str]) -> set[str]:
        self.batch_lookup_calls += 1
        wanted = set(external_ids)
        return {
            e.external_id
            for e in self._events.values()
            if e.external_id is not None and e.external_id in wanted
        }

    async def completed_external_ids(self, external_ids: list[str]) -> set[str]:
        self.completed_lookup_calls += 1
        wanted = set(external_ids)
        return {
            e.external_id
            for e in self._events.values()
            if e.external_id in wanted and e.type is EventType.COMPLETED
        }

    async def external_ids_missing_state_types(self, external_ids: list[str]) -> set[str]:
        wanted = set(external_ids)
        return {
            e.external_id for e in self._events.values() if e.external_id in wanted and _untyped(e)
        }

    async def fill_state_types(
        self, types_by_external_id: Mapping[str, tuple[StateType | None, StateType | None]]
    ) -> int:
        filled = 0
        for event_id, event in list(self._events.items()):
            types = types_by_external_id.get(event.external_id or "")
            if types is None or types[1] is None or not _untyped(event):
                continue
            # Fill only the empty side, never change a value.
            refilled = replace(
                event,
                from_state_type=event.from_state_type or types[0],
                to_state_type=event.to_state_type or types[1],
            )
            if refilled != event:
                self._events[event_id] = refilled
                filled += 1
        return filled

    async def rename_blockers(self, details_by_external_id: Mapping[str, str]) -> int:
        renamed = 0
        blocker_types = (EventType.BLOCKER_ADDED, EventType.BLOCKER_CLEARED)
        for event_id, event in list(self._events.items()):
            detail = details_by_external_id.get(event.external_id or "")
            if detail is None or event.type not in blocker_types or event.detail == detail:
                continue
            self._events[event_id] = replace(event, detail=detail)
            renamed += 1
        return renamed


class FakeDataSource:
    """Configurable DeliveryDataSource returning canned snapshots."""

    def __init__(
        self,
        teams: list[SourceTeam] | None = None,
        projects: list[SourceProject] | None = None,
        work_items: list[SourceWorkItem] | None = None,
        organization_name: str = "Acme Workspace",
        source: TrackerSource = TrackerSource.LINEAR,
    ) -> None:
        self.source = source
        self.teams = teams or []
        self.projects = projects or []
        self.work_items = work_items or []
        self.organization_name = organization_name

    async def fetch_teams(self) -> list[SourceTeam]:
        return self.teams

    async def fetch_projects(self) -> list[SourceProject]:
        return self.projects

    async def fetch_work_items(self, team_external_id: str | None = None) -> list[SourceWorkItem]:
        if team_external_id is None:
            return self.work_items
        return [i for i in self.work_items if i.team_external_id == team_external_id]

    async def fetch_organization_name(self) -> str:
        return self.organization_name


class InMemoryCodeHostSource:
    """Configurable CodeHostSource. Attributes are mutable between syncs.

    `pull_requests` / `deployments` map a codebase external id to its rows;
    fetches return only rows at or after `since` (a PR counts by its latest
    timestamp) and record `(kind, codebase_external_id, since)` in `calls`.
    """

    def __init__(
        self,
        codebases: list[SourceCodebase] | None = None,
        pull_requests: dict[str, list[SourcePullRequest]] | None = None,
        deployments: dict[str, list[SourceDeployment]] | None = None,
        source: CodebaseSource = CodebaseSource.GITHUB,
    ) -> None:
        self.source = source
        self.codebases = codebases or []
        self.pull_requests = pull_requests or {}
        self.deployments = deployments or {}
        self.calls: list[tuple[str, str, datetime]] = []

    async def fetch_codebases(self) -> list[SourceCodebase]:
        return self.codebases

    async def fetch_pull_requests(
        self, codebase_external_id: str, since: datetime
    ) -> list[SourcePullRequest]:
        self.calls.append(("pull_requests", codebase_external_id, since))
        return [
            p
            for p in self.pull_requests.get(codebase_external_id, [])
            if max(t for t in (p.opened_at, p.merged_at, p.closed_at) if t is not None) >= since
        ]

    async def fetch_deployments(
        self, codebase_external_id: str, since: datetime
    ) -> list[SourceDeployment]:
        self.calls.append(("deployments", codebase_external_id, since))
        return [d for d in self.deployments.get(codebase_external_id, []) if d.started_at >= since]


class InMemoryMetricSnapshotRepository:
    def __init__(self, snapshots: list[MetricSnapshot] | None = None) -> None:
        self._snapshots: dict[UUID, MetricSnapshot] = {s.id: s for s in snapshots or []}

    async def add(self, snapshot: MetricSnapshot) -> None:
        self._snapshots[snapshot.id] = snapshot

    async def update(self, snapshot: MetricSnapshot) -> None:
        self._snapshots[snapshot.id] = snapshot

    async def list(
        self, *, team_id: UUID | None = None, project_id: UUID | None = None
    ) -> list[MetricSnapshot]:
        found = [
            s
            for s in self._snapshots.values()
            if (team_id is None or s.team_id == team_id)
            and (project_id is None or s.project_id == project_id)
        ]
        return sorted(found, key=lambda s: s.captured_on)

    async def exists_on(
        self,
        captured_on: date,
        *,
        team_id: UUID | None = None,
        project_id: UUID | None = None,
    ) -> bool:
        scoped = await self.list(team_id=team_id, project_id=project_id)
        return any(s.captured_on == captured_on for s in scoped)


class InMemoryAdviceFeedbackRepository:
    def __init__(self, feedback: list[AdviceFeedback] | None = None) -> None:
        self._feedback: dict[UUID, AdviceFeedback] = {f.id: f for f in feedback or []}

    async def add(self, feedback: AdviceFeedback) -> None:
        self._feedback[feedback.id] = feedback

    async def list_for_persona(
        self, persona: Persona, *, since: datetime | None = None
    ) -> list[AdviceFeedback]:
        found = [
            f
            for f in self._feedback.values()
            if f.persona is persona and (since is None or f.created_at > since)
        ]
        return sorted(found, key=lambda f: f.created_at)


class InMemoryPersonaGuidanceRepository:
    def __init__(self, guidance: list[PersonaGuidance] | None = None) -> None:
        self._guidance: dict[UUID, PersonaGuidance] = {g.id: g for g in guidance or []}

    async def add(self, guidance: PersonaGuidance) -> None:
        self._guidance[guidance.id] = guidance

    async def latest(self, persona: Persona) -> PersonaGuidance | None:
        versions = await self.list_versions(persona)
        return versions[0] if versions else None

    async def list_versions(self, persona: Persona) -> list[PersonaGuidance]:
        found = [g for g in self._guidance.values() if g.persona is persona]
        return sorted(found, key=lambda g: g.version, reverse=True)

    async def get_version(self, persona: Persona, version: int) -> PersonaGuidance | None:
        return next(
            (g for g in self._guidance.values() if g.persona is persona and g.version == version),
            None,
        )


class InMemoryAdviceRunRepository:
    def __init__(self, runs: list[AdviceRun] | None = None) -> None:
        self._runs: dict[UUID, AdviceRun] = {r.id: r for r in runs or []}

    async def add(self, run: AdviceRun) -> None:
        self._runs[run.id] = run

    async def get(self, run_id: UUID) -> AdviceRun | None:
        return self._runs.get(run_id)

    async def update(self, run: AdviceRun) -> None:
        self._runs[run.id] = run

    async def latest(
        self,
        *,
        team_id: UUID | None,
        project_id: UUID | None,
        persona: Persona,
        params: str,
    ) -> AdviceRun | None:
        found = [
            r
            for r in self._runs.values()
            if r.team_id == team_id
            and r.project_id == project_id
            and r.persona is persona
            and r.params == params
        ]
        return max(found, key=lambda r: r.requested_at, default=None)

    async def list_running(self) -> list[AdviceRun]:
        return [r for r in self._runs.values() if r.status is RunStatus.RUNNING]


class InMemoryForecastSnapshotRepository:
    def __init__(self, snapshots: list[ForecastSnapshot] | None = None) -> None:
        self._snapshots: dict[UUID, ForecastSnapshot] = {s.id: s for s in snapshots or []}

    async def add(self, snapshot: ForecastSnapshot) -> None:
        self._snapshots[snapshot.id] = snapshot

    async def update(self, snapshot: ForecastSnapshot) -> None:
        self._snapshots[snapshot.id] = snapshot

    async def list(
        self, *, team_id: UUID | None = None, project_id: UUID | None = None
    ) -> list[ForecastSnapshot]:
        found = [
            s
            for s in self._snapshots.values()
            if (team_id is None or s.team_id == team_id)
            and (project_id is None or s.project_id == project_id)
        ]
        return sorted(found, key=lambda s: s.captured_on)

    async def exists_on(
        self,
        captured_on: date,
        *,
        team_id: UUID | None = None,
        project_id: UUID | None = None,
    ) -> bool:
        scoped = await self.list(team_id=team_id, project_id=project_id)
        return any(s.captured_on == captured_on for s in scoped)


class InMemoryMetricRuleOverridesRepository:
    def __init__(self, rows: list[RuleOverrides] | None = None) -> None:
        self._rows: dict[UUID, RuleOverrides] = {r.id: r for r in rows or []}

    async def get(
        self, organization_id: UUID, *, team_id: UUID | None = None
    ) -> RuleOverrides | None:
        return next(
            (
                r
                for r in self._rows.values()
                if r.organization_id == organization_id and r.team_id == team_id
            ),
            None,
        )

    async def list_for_organization(self, organization_id: UUID) -> list[RuleOverrides]:
        return [r for r in self._rows.values() if r.organization_id == organization_id]

    async def list_recomputing(self) -> list[RuleOverrides]:
        return [
            r for r in self._rows.values() if r.team_id is None and r.recompute.state == "running"
        ]

    async def save(self, overrides: RuleOverrides) -> None:
        existing = self._rows.get(overrides.id)
        # Mirrors the adapter: an existing row keeps its recompute status.
        self._rows[overrides.id] = (
            overrides if existing is None else replace(overrides, recompute=existing.recompute)
        )

    async def save_recompute(self, organization_id: UUID, status: RecomputeStatus) -> None:
        existing = await self.get(organization_id)
        row = existing or RuleOverrides(organization_id=organization_id)
        self._rows[row.id] = replace(row, recompute=status)


class InMemorySyncScheduleRepository:
    def __init__(self, schedules: list[SyncSchedule] | None = None) -> None:
        self._rows: dict[UUID, SyncSchedule] = {s.organization_id: s for s in schedules or []}

    async def get(self, organization_id: UUID) -> SyncSchedule | None:
        return self._rows.get(organization_id)

    async def list_enabled(self) -> list[SyncSchedule]:
        return [s for s in self._rows.values() if s.enabled]

    async def save(self, schedule: SyncSchedule) -> None:
        existing = self._rows.get(schedule.organization_id)
        # Mirrors the adapter: an existing row keeps its last run.
        self._rows[schedule.organization_id] = (
            schedule
            if existing is None
            else replace(
                schedule,
                last_run=existing.last_run,
                last_manual_sync_at=existing.last_manual_sync_at,
            )
        )

    async def record_run(self, organization_id: UUID, run: SyncRun) -> None:
        existing = self._rows.get(organization_id)
        if existing is not None:
            self._rows[organization_id] = replace(existing, last_run=run)

    async def record_manual_sync(self, organization_id: UUID, at: datetime) -> None:
        existing = self._rows.get(organization_id)
        if existing is not None:
            self._rows[organization_id] = replace(existing, last_manual_sync_at=at)


class InMemoryCodebaseRepository:
    def __init__(self, codebases: list[Codebase] | None = None) -> None:
        self._rows: dict[UUID, Codebase] = {c.id: c for c in codebases or []}

    async def add(self, codebase: Codebase) -> None:
        self._rows[codebase.id] = codebase

    async def update(self, codebase: Codebase) -> None:
        self._rows[codebase.id] = codebase

    async def get(self, codebase_id: UUID) -> Codebase | None:
        return self._rows.get(codebase_id)

    async def get_by_external_ids(self, external_ids: list[str]) -> dict[str, Codebase]:
        wanted = set(external_ids)
        return {c.external_id: c for c in self._rows.values() if c.external_id in wanted}

    async def list(self, organization_id: UUID) -> list[Codebase]:
        return [c for c in self._rows.values() if c.organization_id == organization_id]


class InMemoryPullRequestRepository:
    def __init__(self, pull_requests: list[PullRequest] | None = None) -> None:
        self._rows: dict[UUID, PullRequest] = {p.id: p for p in pull_requests or []}

    async def add(self, pull_request: PullRequest) -> None:
        self._rows[pull_request.id] = pull_request

    async def update(self, pull_request: PullRequest) -> None:
        self._rows[pull_request.id] = pull_request

    async def get_by_external_ids(self, external_ids: list[str]) -> dict[str, PullRequest]:
        wanted = set(external_ids)
        return {p.external_id: p for p in self._rows.values() if p.external_id in wanted}

    async def list_for_codebases(self, codebase_ids: list[UUID]) -> list[PullRequest]:
        wanted = set(codebase_ids)
        return sorted(
            (p for p in self._rows.values() if p.codebase_id in wanted),
            key=lambda p: p.opened_at,
        )

    async def count_by_codebase(self, codebase_ids: list[UUID]) -> dict[UUID, int]:
        wanted = set(codebase_ids)
        counts: dict[UUID, int] = {}
        for p in self._rows.values():
            if p.codebase_id in wanted:
                counts[p.codebase_id] = counts.get(p.codebase_id, 0) + 1
        return counts


class InMemoryServiceIncidentRepository:
    def __init__(self, incidents: list[ServiceIncident] | None = None) -> None:
        self._rows: dict[UUID, ServiceIncident] = {i.id: i for i in incidents or []}

    async def add(self, incident: ServiceIncident) -> None:
        self._rows[incident.id] = incident

    async def update(self, incident: ServiceIncident) -> None:
        self._rows[incident.id] = incident

    async def get_by_external_ids(self, external_ids: list[str]) -> dict[str, ServiceIncident]:
        wanted = set(external_ids)
        return {i.external_id: i for i in self._rows.values() if i.external_id in wanted}

    async def list(self, organization_id: UUID) -> list[ServiceIncident]:
        return sorted(
            (i for i in self._rows.values() if i.organization_id == organization_id),
            key=lambda i: i.opened_at,
        )


class InMemoryIncidentSource:
    """Configurable IncidentSource; `calls` records each `since`."""

    def __init__(self, incidents: list[SourceIncident] | None = None) -> None:
        self.incidents = incidents or []
        self.calls: list[datetime] = []

    async def fetch_incidents(self, since: datetime) -> list[SourceIncident]:
        self.calls.append(since)
        return self.incidents


class InMemoryDatadogSource(InMemoryCodeHostSource):
    """Configurable DatadogSource: the code-host fake stamped DATADOG, plus incidents."""

    def __init__(
        self,
        codebases: list[SourceCodebase] | None = None,
        deployments: dict[str, list[SourceDeployment]] | None = None,
        incidents: list[SourceIncident] | None = None,
    ) -> None:
        super().__init__(
            codebases=codebases, deployments=deployments, source=CodebaseSource.DATADOG
        )
        self.incidents = incidents or []

    async def fetch_incidents(self, since: datetime) -> list[SourceIncident]:
        return self.incidents


class InMemoryDeploymentRepository:
    def __init__(self, deployments: list[Deployment] | None = None) -> None:
        self._rows: dict[UUID, Deployment] = {d.id: d for d in deployments or []}

    async def add(self, deployment: Deployment) -> None:
        self._rows[deployment.id] = deployment

    async def update(self, deployment: Deployment) -> None:
        self._rows[deployment.id] = deployment

    async def get_by_external_ids(self, external_ids: list[str]) -> dict[str, Deployment]:
        wanted = set(external_ids)
        return {d.external_id: d for d in self._rows.values() if d.external_id in wanted}

    async def list_for_codebases(self, codebase_ids: list[UUID]) -> list[Deployment]:
        wanted = set(codebase_ids)
        return sorted(
            (d for d in self._rows.values() if d.codebase_id in wanted),
            key=lambda d: d.started_at,
        )

    async def count_by_codebase(self, codebase_ids: list[UUID]) -> dict[UUID, int]:
        wanted = set(codebase_ids)
        counts: dict[UUID, int] = {}
        for d in self._rows.values():
            if d.codebase_id in wanted:
                counts[d.codebase_id] = counts.get(d.codebase_id, 0) + 1
        return counts

    async def oldest_pending_started_at(
        self, codebase_id: UUID, *, since: datetime
    ) -> datetime | None:
        starts = [
            d.started_at
            for d in self._rows.values()
            if d.codebase_id == codebase_id
            and d.status == DeploymentStatus.PENDING
            and d.started_at >= since
        ]
        return min(starts, default=None)


class FakeClock:
    """A monotonic clock that moves only when a test advances it."""

    def __init__(self, start: float = 0.0) -> None:
        self._now = start

    def __call__(self) -> float:
        return self._now

    def advance(self, delta: timedelta) -> None:
        self._now += delta.total_seconds()
