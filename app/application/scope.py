"""Shared scope loading for the analytics use cases.

Metrics, forecasting, snapshots and the advisor all start from the same
picture: every work item in a scope plus each item's ordered events, folded
with the rules of the item's team. This module is the one place that picture
gets assembled — a semantic drift between two copies of this loop is
exactly where remaining-count bugs hide.
"""

from collections import defaultdict
from collections.abc import Mapping
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Self
from uuid import UUID

from app.application.metric_rules.resolver import MetricRulesResolver, ResolvedRules
from app.application.parent_links import ParentLinks, parents_at, sub_issue_links
from app.domain._time import utcnow
from app.domain.events.entities import Event, EventType
from app.domain.events.repository import EventRepository
from app.domain.events.timeline import creation_state
from app.domain.metric_rules.entities import DEFAULT_RULES, MetricRules
from app.domain.metrics.samples import FlowSample, derive_flow_sample, state_type_at, tracker_open
from app.domain.work_items.entities import OPEN_STATE_TYPES, Iteration, WorkItem, WorkItemType
from app.domain.work_items.iterations import current_iteration
from app.domain.work_items.repository import WorkItemRepository


@dataclass(frozen=True)
class ScopeSamples:
    """One scope load: per-item event streams, derived samples, item count.

    `streams` holds one occurred_at-ordered event list per work item that
    has events, born-done items and parents excluded (per their team's rules).
    `item_count` counts every item in the scope, including eventless backlog
    but not those excluded records. `items_with_samples` pairs each evented item with its
    derived sample (aging WIP needs item identity). `stream_rules[i]` are the
    rules stream i was folded with (its item's team's); `rules` are the
    scope's own (its team's; a project's per ADR-0020). `remaining_count` is
    the forecast's remaining work: open items whose state type the scope's
    remaining_state_types counts; None only for a hand-built scope.
    `iterations` names the current iterations the count was narrowed to (the
    remaining_iterations rule at "current"); empty when it counts any.
    """

    streams: list[list[Event]]
    samples: list[FlowSample]
    item_count: int
    items_with_samples: list[tuple[WorkItem, FlowSample]] = field(default_factory=list)
    stream_rules: list[MetricRules] = field(default_factory=list)
    rules: MetricRules = DEFAULT_RULES
    remaining_count: int | None = None
    iterations: tuple[str, ...] = ()

    @property
    def tracker_open(self) -> list[bool] | None:
        """Per stream, whether the tracker still shows its item started (samples.tracker_open).

        None for a hand-built scope with no items, so the events decide.
        """
        if not self.items_with_samples:
            return None
        return [tracker_open(item.state_type) for item, _ in self.items_with_samples]


def _filter_items(
    items: list[WorkItem],
    rules: ResolvedRules,
    types: AbstractSet[WorkItemType] | None,
    exclude_states: AbstractSet[str] | None,
) -> list[WorkItem]:
    """Items of the requested effective types, minus excluded states (case-insensitive).

    The type filter reads each item's effective type (its team's
    type_labels), not the stored one.

    ponytail: in-Python filter over the scope's items; push into the
    repository query if scopes grow past what one list comfortably holds.
    """
    if types is not None:
        items = [item for item in items if rules.for_team(item.team_id).type_of(item) in types]
    if exclude_states is not None:
        excluded = {state.casefold() for state in exclude_states}
        items = [item for item in items if item.state.casefold() not in excluded]
    return items


@dataclass(frozen=True)
class ScopeData:
    """A scope's raw picture: its items, their events, and the rules that fold them.

    `samples()` derives the analytics view now, or as of a past instant —
    snapshot capture and the history recompute replay a scope that way.
    `iterations` holds each team's iterations, seen on its unfiltered items.
    `family` holds the unfiltered items, and `events` covers them all, when
    some team in the scope has count_sub_issues off (ADR-0033): the rule
    drops sub-issues and rolls their starts up into their parents by the
    parent links of each instant (parent_links.py), whatever the filter.
    Empty otherwise. `children_anywhere` (any team) and their
    `child_parent_events` are loaded when some team has count_parent_issues
    off: whether an item was a parent on a day reads its children's history.
    """

    items: list[WorkItem]
    events: Mapping[UUID, list[Event]]
    rules: ResolvedRules = field(default_factory=ResolvedRules)
    iterations: Mapping[UUID, tuple[Iteration, ...]] = field(default_factory=dict)
    family: tuple[WorkItem, ...] = ()
    children_anywhere: tuple[WorkItem, ...] = ()
    child_parent_events: Mapping[UUID, list[Event]] = field(default_factory=dict)

    def samples(self, *, as_of: datetime | None = None) -> ScopeSamples:
        """The scope's samples; with `as_of`, as it stood at that instant."""
        streams: list[list[Event]] = []
        stream_rules: list[MetricRules] = []
        pairs: list[tuple[WorkItem, FlowSample]] = []
        item_count = remaining = 0
        current = self._current_iterations(as_of or utcnow())
        links = self._links(as_of)
        for item in self.items:
            folded = self._fold(item, as_of, links)
            if folded is None:
                continue
            stream, sample = folded
            item_count += 1
            if self._remains(item, sample, as_of) and _in_current_iteration(item, current):
                remaining += 1
            if sample is None:
                continue  # eventless backlog: counted, nothing to measure
            streams.append(stream)
            stream_rules.append(self.rules.for_team(item.team_id))
            pairs.append((item, sample))
        return ScopeSamples(
            streams=streams,
            samples=[sample for _, sample in pairs],
            item_count=item_count,
            items_with_samples=pairs,
            stream_rules=stream_rules,
            rules=self.rules.scope,
            remaining_count=remaining,
            iterations=tuple(sorted({i.name for i in (current or {}).values() if i is not None})),
        )

    def filtered(
        self,
        *,
        types: AbstractSet[WorkItemType] | None = None,
        exclude_states: AbstractSet[str] | None = None,
    ) -> Self:
        """This picture narrowed to the requested item types and states.

        Returns `self` when nothing is filtered, so a caller holding both
        views can reuse one fold. Same narrowing `ScopeSampleLoader` applies
        at load time.
        """
        if types is None and exclude_states is None:
            return self
        items = _filter_items(self.items, self.rules, types, exclude_states)
        kept = {item.id for item in items} | {item.id for item in self.family}
        events = {item_id: stream for item_id, stream in self.events.items() if item_id in kept}
        return replace(self, items=items, events=events)

    def _links(self, as_of: datetime | None) -> ParentLinks:
        """The parent links among the scope's items at `as_of` (empty when no rule needs them)."""
        links = ParentLinks()
        if self.family:
            links = sub_issue_links(
                self.family,
                self.events,
                as_of,
                lambda parent: self._existed(parent, as_of),
            )
        if self.children_anywhere:
            ids, source_ids = parents_at(self.children_anywhere, self.child_parent_events, as_of)
            links = replace(links, parent_ids=ids, parent_source_ids=source_ids)
        return links

    def _fold(
        self, item: WorkItem, as_of: datetime | None, links: ParentLinks
    ) -> tuple[list[Event], FlowSample | None] | None:
        """The item's stream and sample; None when it is outside the scope's picture.

        Outside: it didn't exist yet at `as_of`, or its team's rules leave it
        out of every metric — a born-done record (logged already done), a
        parent issue (its sub-issues carry the work), or a sub-issue of an
        in-scope parent (the parent carries it). Under count_sub_issues off,
        the parent starts with its earliest in-scope descendant.
        """
        stream = self._stream(item, as_of)
        if stream is None:
            return None
        rules = self.rules.for_team(item.team_id)
        if self._left_out(item, rules, links):
            return None
        # The full history, not the as-of slice: a cut before the item's first
        # transition must still know which state it was created in.
        born_in = creation_state(self.events.get(item.id, []), item.state)
        earliest = None if rules.count_sub_issues else self._descendant_start(item, as_of, links)
        sample = derive_flow_sample(stream, rules, born_in=born_in, earliest_start=earliest)
        if sample is not None and sample.born_done and rules.exclude_born_done:
            return None
        if earliest is not None and sample is not None:
            stream = _with_rolled_start(item, stream, sample)
        return stream, sample

    def _left_out(self, item: WorkItem, rules: MetricRules, links: ParentLinks) -> bool:
        """Whether the item's team's rules leave it out as a parent or as a sub-issue."""
        if links.is_parent(item) and not rules.count_parent_issues:
            return True
        return item.id in links.sub_issue_ids and not rules.count_sub_issues

    def _descendant_start(
        self, item: WorkItem, as_of: datetime | None, links: ParentLinks
    ) -> datetime | None:
        """The earliest start among the item's in-scope descendants, as of `as_of`.

        Descendants follow the parent links of that instant. Each is folded
        with its own team's rules; only one that is not canceled and not
        moved back counts (its work is real or done).
        """
        starts: list[datetime] = []
        seen: set[UUID] = {item.id}
        pending = list(links.children.get(item.id, ()))
        while pending:
            child = pending.pop()
            if child.id in seen:
                continue
            seen.add(child.id)
            pending.extend(links.children.get(child.id, ()))
            start = self._live_start(child, as_of)
            if start is not None:
                starts.append(start)
        return min(starts, default=None)

    def _live_start(self, item: WorkItem, as_of: datetime | None) -> datetime | None:
        """The item's start when it is started and neither canceled nor moved back."""
        stream = self._stream(item, as_of)
        if not stream:
            return None
        born_in = creation_state(self.events.get(item.id, []), item.state)
        sample = derive_flow_sample(stream, self.rules.for_team(item.team_id), born_in=born_in)
        if sample is None or sample.canceled or sample.stopped_at is not None:
            return None
        return sample.started_at

    def _remains(self, item: WorkItem, sample: FlowSample | None, as_of: datetime | None) -> bool:
        """Open (not completed, not canceled) and in a state type the scope counts as remaining.

        The state type is read from the item's FULL stream: the as-of-truncated
        one has lost the later transition whose from-type says what the item
        was at `as_of`. The rule filters among the open types only: a
        Done/Canceled-typed item whose sample is still open counts, as before
        the rule existed.
        """
        if sample is not None and (sample.completed_at is not None or sample.canceled):
            return False
        state_type = state_type_at(self.events.get(item.id, []), as_of, item.state_type)
        return (
            state_type not in OPEN_STATE_TYPES
            or state_type in self.rules.scope.remaining_state_types
        )

    def _current_iterations(self, at: datetime) -> dict[UUID, Iteration | None] | None:
        """Each team's current iteration at `at`; None when the scope counts any iteration."""
        if self.rules.scope.remaining_iterations != "current":
            return None
        return {team: current_iteration(found, at) for team, found in self.iterations.items()}

    def _existed(self, item: WorkItem, as_of: datetime | None) -> bool:
        """Whether the item existed at `as_of`: `_stream` is not None, without building it."""
        if as_of is None:
            return True
        events = self.events.get(item.id, [])
        if not events:
            return item.created_at <= as_of
        return any(event.occurred_at <= as_of for event in events)

    def _stream(self, item: WorkItem, as_of: datetime | None) -> list[Event] | None:
        """The item's events up to `as_of`; None when the item didn't exist then."""
        stream = self.events.get(item.id, [])
        if as_of is None:
            return stream
        if not stream:
            return [] if item.created_at <= as_of else None
        return [event for event in stream if event.occurred_at <= as_of] or None


def _drops_sub_issues(items: list[WorkItem], rules: ResolvedRules) -> bool:
    """Whether some item's team has count_sub_issues off."""
    teams = {item.team_id for item in items}
    return any(not rules.for_team(team).count_sub_issues for team in teams)


def _with_rolled_start(item: WorkItem, stream: list[Event], sample: FlowSample) -> list[Event]:
    """The stream plus a STARTED at a rolled-up start earlier than the item's own.

    Stream readers (the CFD, state time) then see the parent in progress from
    the same instant its sample does. recorded_at is the start itself, so
    the freshness reads (max recorded_at) never move forward.
    """
    own = next((e.occurred_at for e in stream if e.type is EventType.STARTED), None)
    started = sample.started_at
    if started is None or (own is not None and own <= started):
        return stream
    synthetic = Event(
        work_item_id=item.id, type=EventType.STARTED, occurred_at=started, recorded_at=started
    )
    return [*stream, synthetic]


def _in_current_iteration(item: WorkItem, current: Mapping[UUID, Iteration | None] | None) -> bool:
    """In its own team's current iteration, or in none (unplanned work); True when the rule is off.

    A team with no current iteration (none at all, or all in the past) keeps
    every item: the rule has no effect for it, rather than dropping open work.

    ponytail: replays (`as_of`) read each item's current iteration, not the
    one it had at `as_of`, so a rolled-over item reads as its new iteration.
    Upgrade path: Linear IssueHistory fromCycle/toCycle or Jira sprint
    history (ADR-0031).
    """
    if current is None or item.iteration is None:
        return True
    team_current = current.get(item.team_id)
    return team_current is None or item.iteration.external_id == team_current.external_id


class ScopeSampleLoader:
    """Loads a scope's items + events once, with the rules that fold them."""

    def __init__(
        self,
        work_items: WorkItemRepository,
        events: EventRepository,
        rules: MetricRulesResolver | None = None,
    ) -> None:
        self._work_items = work_items
        self._events = events
        self._rules = rules

    async def load_data(
        self,
        *,
        team_id: UUID | None = None,
        project_id: UUID | None = None,
        types: AbstractSet[WorkItemType] | None = None,
        exclude_states: AbstractSet[str] | None = None,
    ) -> ScopeData:
        items = await self._work_items.list(team_id=team_id, project_id=project_id)
        # Rules first: the type filter reads each item's effective type
        # (its team's type_labels), not the stored one.
        rules = (
            await self._rules.resolve(
                team_id=team_id,
                project_id=project_id,
                item_team_ids={item.team_id for item in items},
            )
            if self._rules is not None
            else ResolvedRules()
        )
        # Before the page filters: a filter must not move a team's current iteration.
        iterations = (
            await self._work_items.iterations_by_team({item.team_id for item in items})
            if rules.scope.remaining_iterations == "current"
            else {}
        )
        # Every item's events when a team drops sub-issues: the links of each
        # instant read them, and a filter must keep the parents' roll-up.
        family = tuple(items) if _drops_sub_issues(items, rules) else ()
        children, child_events = await self._children_anywhere(items, rules)
        items = _filter_items(items, rules, types, exclude_states)
        events = await self._events.list_for_work_items(
            list({item.id for item in items} | {item.id for item in family})
        )
        by_item: defaultdict[UUID, list[Event]] = defaultdict(list)
        for event in events:
            by_item[event.work_item_id].append(event)
        return ScopeData(
            items=items,
            events=dict(by_item),
            rules=rules,
            iterations={team: tuple(found) for team, found in iterations.items()},
            family=family,
            children_anywhere=children,
            child_parent_events=child_events,
        )

    async def _children_anywhere(
        self, items: list[WorkItem], rules: ResolvedRules
    ) -> tuple[tuple[WorkItem, ...], dict[UUID, list[Event]]]:
        """The current and former children (any team) of `items`, with their parent history.

        Loaded only when some item's team has count_parent_issues off.
        """
        teams = {item.team_id for item in items}
        if all(rules.for_team(team).count_parent_issues for team in teams):
            return (), {}
        source_ids = [item.external_id for item in items if item.external_id]
        named = await self._events.parent_events_naming(source_ids)
        children = await self._work_items.list_children(
            [item.id for item in items], list({event.work_item_id for event in named})
        )
        history = await self._events.list_for_work_items(
            [child.id for child in children], types={EventType.PARENT_CHANGED}
        )
        by_child: defaultdict[UUID, list[Event]] = defaultdict(list)
        for event in history:
            by_child[event.work_item_id].append(event)
        return tuple(children), dict(by_child)

    async def load(
        self,
        *,
        team_id: UUID | None = None,
        project_id: UUID | None = None,
        types: AbstractSet[WorkItemType] | None = None,
        exclude_states: AbstractSet[str] | None = None,
    ) -> ScopeSamples:
        data = await self.load_data(
            team_id=team_id, project_id=project_id, types=types, exclude_states=exclude_states
        )
        return data.samples()
