"""Translate Linear GraphQL payloads into platform-neutral Source* types.

Linear specifics (field names, workflow-state `type` values) stop here —
nothing outside this package sees a Linear payload.
"""

import logging
from collections.abc import Mapping
from datetime import datetime
from typing import Any

from app.domain.events.entities import EventType
from app.domain.sync.source import (
    SPAN_MOVE_MARKER,
    SourceEvent,
    SourcePerson,
    SourceProject,
    SourceTeam,
    SourceWorkItem,
)
from app.domain.work_items.entities import Iteration, StateType, WorkItemPriority, WorkItemType
from app.infrastructure.connectors.people import _EMAIL_MAX, _NAME_MAX, _detail, _readable_name

logger = logging.getLogger(__name__)

# History page size the issues query requests per issue (the datasource
# interpolates it). A history of exactly this length has likely been
# truncated by the cap — older events are silently missing.
HISTORY_PAGE_SIZE = 250
# State spans per page: an issue has few, and a smaller page keeps the
# issues query under Linear's complexity limit; longer ones are paged.
STATE_HISTORY_PAGE_SIZE = 50


def map_team(node: dict[str, Any]) -> SourceTeam:
    return SourceTeam(external_id=node["id"], name=node["name"])


def map_project(node: dict[str, Any]) -> SourceProject:
    # Every team is kept in Linear's order: the home team is the first one
    # Atlas has synced (the sync decides), and a project's teams are derived
    # from its items.
    return SourceProject(
        external_id=node["id"],
        name=node["name"],
        team_external_ids=tuple(team["id"] for team in node["teams"]["nodes"]),
    )


def history_incomplete(node: dict[str, Any]) -> bool:
    """Whether the issue's history still has a page the data source didn't fetch."""
    page_info = node["history"].get("pageInfo") or {}
    return bool(page_info.get("hasNextPage"))


def _spans(node: dict[str, Any]) -> list[dict[str, Any]]:
    """The issue's state spans, oldest first; a deleted workflow state has state null."""
    spans = (node.get("stateHistory") or {}).get("nodes") or []
    return sorted(spans, key=lambda s: datetime.fromisoformat(s["startedAt"]))


def state_history_incomplete(node: dict[str, Any]) -> bool:
    """Whether the issue's state spans are missing, unfetched, or name no state.

    Linear always has the current stay, so a history with no known state is
    not a full answer: its moves must not replace stored ones.
    """
    spans = node.get("stateHistory")
    if not isinstance(spans, dict):
        return True
    page_info = spans.get("pageInfo") or {}
    known = any(span.get("state") is not None for span in _spans(node))
    return bool(page_info.get("hasNextPage")) or not known


def _history_initial_state_type(node: dict[str, Any]) -> str | None:
    """The creation state type from history entries, for an issue without spans.

    The earliest transition's fromState; with none, the current state.
    """
    transitions = [e for e in node["history"]["nodes"] if e.get("toState") is not None]
    if not transitions:
        return str(node["state"]["type"])
    earliest = min(transitions, key=lambda e: datetime.fromisoformat(e["createdAt"]))
    from_state = earliest.get("fromState")
    return str(from_state["type"]) if from_state else None


def _initial_state_type(node: dict[str, Any]) -> str | None:
    """The Linear state type the issue was created in: its first span's.

    None when that state was deleted. Without spans, the history decides.
    """
    spans = _spans(node)
    if not spans:
        return _history_initial_state_type(node)
    first = spans[0].get("state")
    return str(first["type"]) if first is not None else None


def _moves(node: dict[str, Any]) -> list[SourceEvent]:
    """The issue's state moves: from its spans, or from its history entries
    when Linear sent no span with a known state (the pre-ADR-0035 source)."""
    if any(span.get("state") is not None for span in _spans(node)):
        return _span_moves(node)
    return [
        event
        for entry in node["history"]["nodes"]
        if entry.get("toState") is not None
        for event in _move_events(
            entry["id"],
            datetime.fromisoformat(entry["createdAt"]),
            entry.get("fromState"),
            entry["toState"],
        )
    ]


def _span_moves(node: dict[str, Any]) -> list[SourceEvent]:
    """One move per span after the first whose state still exists (ADR-0035).

    The move comes from the last earlier known state (None when the only
    earlier spans were of deleted states). Keyed by content, not the span id.
    """
    events: list[SourceEvent] = []
    before: dict[str, Any] | None = None
    for index, span in enumerate(_spans(node)):
        state = span.get("state")
        if state is None:
            continue
        if index > 0:
            external_id = f"{node['id']}{SPAN_MOVE_MARKER}{span['startedAt']}"
            occurred_at = datetime.fromisoformat(span["startedAt"])
            events.extend(_move_events(external_id, occurred_at, before, state))
        before = state
    return events


# Events implied by the state type an issue was created in. Linear's history
# has no creation entry, so these stamp it: born started → STARTED at
# creation; born completed (logged after the fact) → COMPLETED at creation,
# which analytics read as a record, not flow (FlowSample.born_done).
_BORN_IN = {
    "started": ("started", EventType.STARTED),
    "completed": ("created-done", EventType.COMPLETED),
}


def _initial_events(node: dict[str, Any], created_at: datetime) -> list[SourceEvent]:
    """CREATED, plus the STARTED/COMPLETED its initial state implies.

    Deterministic derived external_ids keep re-syncs idempotent and let a
    re-sync backfill items synced before an event kind existed.
    """
    events = [
        SourceEvent(
            external_id=f"{node['id']}:created",
            type=EventType.CREATED,
            occurred_at=created_at,
        )
    ]
    implied = _BORN_IN.get(_initial_state_type(node) or "")
    if implied is not None:
        suffix, event_type = implied
        events.append(
            SourceEvent(
                external_id=f"{node['id']}:{suffix}",
                type=event_type,
                occurred_at=created_at,
            )
        )
    return events


# The identity model (a Linear user becomes a Person) is in ADR-0021.
def _assignee(node: dict[str, Any]) -> SourcePerson | None:
    # .get: an assignee without an id or a name reads as unassigned — a
    # KeyError would drop (and prune) the whole issue.
    user = node.get("assignee") or {}
    user_id, name, email = user.get("id"), user.get("name"), user.get("email")
    if not user_id or not str(name or "").strip():
        return None
    return SourcePerson(
        external_id=str(user_id),
        name=_readable_name(str(name))[:_NAME_MAX],
        email=str(email)[:_EMAIL_MAX] if email else None,
    )


def map_issue(node: dict[str, Any], label_names: Mapping[str, str] | None = None) -> SourceWorkItem:
    names = label_names or {}
    created_at = datetime.fromisoformat(node["createdAt"])
    history_nodes = node["history"]["nodes"]
    if history_incomplete(node):
        logger.warning(
            "Linear issue %s history is incomplete after %d entries; older events may be missing",
            node["id"],
            len(history_nodes),
        )
    events = [
        *_initial_events(node, created_at),
        *_born_label_events(node, created_at, names),
        *_born_parent_events(node, created_at),
        *_moves(node),
    ]
    aliases = _blocker_aliases(node)
    for entry in history_nodes:
        events.extend(map_history_entry(entry, names, aliases))
    canceled_at = node.get("canceledAt")
    if canceled_at:
        # Keyed by time: a reopen-then-recancel carries a new canceledAt and
        # must land as a new event (events are insert-only).
        # ponytail: Canceled -> Todo without a restart leaves this event in
        # place, so the item still reads canceled; emit a reopen signal from
        # history if that ever matters.
        events.append(
            SourceEvent(
                external_id=f"{node['id']}:canceled:{canceled_at}",
                type=EventType.CANCELED,
                occurred_at=datetime.fromisoformat(canceled_at),
            )
        )
    events.extend(_archive_events(node))
    project = node.get("project")
    # completedAt feeds completed_at (the sync synthesizes a missing
    # COMPLETED from it); cancellation arrives as the CANCELED event above.
    completed_at = node.get("completedAt")
    return SourceWorkItem(
        external_id=node["id"],
        key=node.get("identifier"),
        title=node["title"],
        # Linear has no story/task/bug field: every item is TASK, and the team's
        # type_labels rule classifies at read time (MetricRules.type_of).
        type=WorkItemType.TASK,
        state=node["state"]["name"],
        state_type=_state_type(node["state"]),
        labels=tuple(_detail(names[i]) for i in node.get("labelIds") or () if i in names),
        parent_external_id=(node.get("parent") or {}).get("id"),
        assignee=_assignee(node),
        team_external_id=node["team"]["id"],
        project_external_id=project["id"] if project else None,
        created_at=created_at,
        completed_at=datetime.fromisoformat(completed_at) if completed_at else None,
        events=tuple(events),
        # .get: the field is optional — a node without it must not be dropped as malformed.
        url=node.get("url"),
        priority=_priority(node.get("priority")),
        iteration=_iteration(node),
        replaces_moves=not state_history_incomplete(node),
    )


def _iteration(node: dict[str, Any]) -> Iteration | None:
    """The issue's cycle as an Iteration; None when it has none."""
    cycle = node.get("cycle")
    if not cycle:
        return None
    # Linear cycles often have no name: fall back to "Cycle <number>".
    return Iteration(
        external_id=cycle["id"],
        name=cycle.get("name") or f"Cycle {cycle['number']}",
        starts_at=datetime.fromisoformat(cycle["startsAt"]),
        ends_at=datetime.fromisoformat(cycle["endsAt"]),
    )


# Linear's priority numbers. ponytail: only the current priority is stored, so
# a bug escalated after its fix reads under its new priority. Upgrade path:
# Linear history fromPriority / toPriority.
_PRIORITIES = {
    0: WorkItemPriority.NONE,
    1: WorkItemPriority.URGENT,
    2: WorkItemPriority.HIGH,
    3: WorkItemPriority.MEDIUM,
    4: WorkItemPriority.LOW,
}
# ponytail: warned once per value per process, as _warned_codes.
_warned_priorities: set[str] = set()


def _priority(value: object) -> WorkItemPriority | None:
    """The domain priority of Linear's (Float) priority; None when absent or unknown."""
    if value is None:
        return None
    priority = None
    if isinstance(value, int | float) and not isinstance(value, bool) and value == int(value):
        priority = _PRIORITIES.get(int(value))
    if priority is None:
        _warn_unknown_priority(value)
    return priority


def _warn_unknown_priority(value: object) -> None:
    key = repr(value)
    if key not in _warned_priorities:
        _warned_priorities.add(key)
        logger.warning("Ignoring unknown Linear priority %s", key)


# Linear state types outside the shared StateType vocabulary, by meaning: a
# Duplicate closes the issue undelivered (Linear also stamps its canceledAt).
_STATE_TYPE_ALIASES = {"duplicate": StateType.CANCELED}


def _state_type(state: dict[str, Any] | None) -> StateType | None:
    """The domain category of a Linear workflow state; None for an unknown type."""
    if state is None:
        return None
    alias = _STATE_TYPE_ALIASES.get(state["type"])
    if alias is not None:
        return alias
    try:
        return StateType(state["type"])
    except ValueError:
        return None


def _archive_events(node: dict[str, Any]) -> list[SourceEvent]:
    """CANCELED at archivedAt for an issue archived while still open.

    Linear hides archived issues: one archived before it was done or
    canceled was abandoned, so it closes undelivered (out of WIP and forecast
    remaining). Closed issues — Linear auto-archives them — keep their
    outcome. Keyed by time like canceledAt, so a re-archive is a new event.

    ponytail: an unarchived issue keeps this event and reads canceled until
    it starts again; emit a reopen from history if unarchiving ever matters.
    """
    archived_at = node.get("archivedAt")
    if not archived_at or _state_type(node["state"]) in (StateType.COMPLETED, StateType.CANCELED):
        return []
    return [
        SourceEvent(
            external_id=f"{node['id']}:archived:{archived_at}",
            type=EventType.CANCELED,
            occurred_at=datetime.fromisoformat(archived_at),
        )
    ]


# Linear's IssueHistory.relationChanges codes are undocumented; decoded
# against a live workspace on 2026-10-04 (spec: sync-captured metric rules).
# On the issue whose history holds the entry: "ab"/"rb" = a "blocked by
# <identifier>" relation added/removed; "br"/"bo" = that blocker resolved/
# reopened (Linear writes them ~0.2 s after the blocker completes or
# reopens). "ax", "rx", "xr", "xo" are the same four seen from the blocker's
# side; "ar"/"rr" (related) and "ad"/"am"/"rd"/"rm" (duplicate) don't block.
# Only the blocked side becomes events, so a blocker never blocks itself.
# Each entry names the blocker by its identifier at that moment: a blocker
# moved to another team is added as ENG-664 and resolved as OPS-1480, so
# events carry the blocker's current identifier (_blocker_aliases).
_BLOCKER_CODES = {
    "ab": EventType.BLOCKER_ADDED,
    "bo": EventType.BLOCKER_ADDED,
    "rb": EventType.BLOCKER_CLEARED,
    "br": EventType.BLOCKER_CLEARED,
}
_NON_BLOCKING_CODES = frozenset({"ax", "rx", "xr", "xo", "ar", "rr", "ad", "am", "rd", "rm"})
# ponytail: warned once per code per process — enough to notice Linear
# adding a code; reset per sync if anyone needs the repeat.
_warned_codes: set[str] = set()


def _warn_unknown_code(code: str) -> None:
    if "b" in code and code not in _NON_BLOCKING_CODES and code not in _warned_codes:
        _warned_codes.add(code)
        logger.warning("Ignoring unknown Linear relation-change code %r", code)


# ponytail: only the issue's current "blocked by" relations are known, so a
# relation removed after its blocker moved teams keeps the old identifier on
# its add and never pairs. Upgrade path: store each work item's
# previousIdentifiers and resolve blocker identifiers at read time.
def _blocker_aliases(node: dict[str, Any]) -> dict[str, str]:
    """Each current blocker's previous identifiers → its current identifier."""
    aliases: dict[str, str] = {}
    for relation in (node.get("inverseRelations") or {}).get("nodes") or ():
        if not isinstance(relation, dict) or relation.get("type") != "blocks":
            continue
        blocker = relation.get("issue") or {}
        for previous in blocker.get("previousIdentifiers") or ():
            aliases[previous] = blocker["identifier"]
    return aliases


def _relation_events(
    entry: dict[str, Any], occurred_at: datetime, aliases: Mapping[str, str]
) -> list[SourceEvent]:
    """Blocked-side "blocked by" relation changes → BLOCKER_ADDED/CLEARED (history only)."""
    events: list[SourceEvent] = []
    for change in entry.get("relationChanges") or ():
        if not isinstance(change, dict):
            continue
        code, identifier = change.get("type"), change.get("identifier")
        if not isinstance(code, str) or not isinstance(identifier, str):
            continue
        event_type = _BLOCKER_CODES.get(code)
        if event_type is None:
            _warn_unknown_code(code)
            continue
        events.append(
            SourceEvent(
                external_id=f"{entry['id']}:blocker:{code}:{identifier}",
                type=event_type,
                occurred_at=occurred_at,
                detail=_detail(aliases.get(identifier, identifier)),
            )
        )
    return events


_LABEL_CHANGES = (
    ("addedLabelIds", EventType.LABEL_ADDED, "label-added"),
    ("removedLabelIds", EventType.LABEL_REMOVED, "label-removed"),
)


# ponytail: a label event stores the label's name at sync time, so a label
# renamed later keeps its old name on past events. Upgrade path: key events
# by label id and resolve the name at read time.
def _label_events(
    entry: dict[str, Any], occurred_at: datetime, label_names: Mapping[str, str]
) -> list[SourceEvent]:
    """Raw label changes, named; whether a label means blocked is a read-time rule."""
    events: list[SourceEvent] = []
    for key, event_type, suffix in _LABEL_CHANGES:
        for label_id in entry.get(key) or ():
            name = label_names.get(label_id)
            if name is None:
                continue  # a deleted label: no name to match rules against
            events.append(
                SourceEvent(
                    external_id=f"{entry['id']}:{suffix}:{label_id}",
                    type=event_type,
                    occurred_at=occurred_at,
                    detail=_detail(name),
                )
            )
    return events


def _born_label_events(
    node: dict[str, Any], created_at: datetime, label_names: Mapping[str, str]
) -> list[SourceEvent]:
    """LABEL_ADDED at creation for the labels the issue was created with.

    History has no creation entry: a label the issue carries with no add in
    history, or whose first history mention is a removal, was there from
    the start.
    """
    first_was_add: dict[str, bool] = {}
    for entry in sorted(
        node["history"]["nodes"], key=lambda e: datetime.fromisoformat(e["createdAt"])
    ):
        for label_id in entry.get("addedLabelIds") or ():
            first_was_add.setdefault(label_id, True)
        for label_id in entry.get("removedLabelIds") or ():
            first_was_add.setdefault(label_id, False)
    born = {label_id for label_id in node.get("labelIds") or () if label_id not in first_was_add}
    born |= {label_id for label_id, was_add in first_was_add.items() if not was_add}
    return [
        SourceEvent(
            external_id=f"{node['id']}:label-born:{label_id}",
            type=EventType.LABEL_ADDED,
            occurred_at=created_at,
            detail=_detail(label_names[label_id]),
        )
        for label_id in sorted(born)
        if label_id in label_names
    ]


def _move_events(
    external_id: str,
    occurred_at: datetime,
    from_state: dict[str, Any] | None,
    to_state: dict[str, Any],
) -> list[SourceEvent]:
    """A state move with its state types; leaving a started state for a
    non-started, non-completed one also emits a derived STOPPED."""
    events = [
        SourceEvent(
            external_id=external_id,
            type=_event_type(from_state, to_state),
            occurred_at=occurred_at,
            from_state=from_state["name"] if from_state else None,
            to_state=to_state["name"],
            from_state_type=_state_type(from_state),
            to_state_type=_state_type(to_state),
        )
    ]
    if (
        from_state is not None
        and from_state["type"] == "started"
        and to_state["type"] not in ("started", "completed")
    ):
        # Left progress without completing (moved back or canceled).
        events.append(
            SourceEvent(
                external_id=f"{external_id}:stopped",
                type=EventType.STOPPED,
                occurred_at=occurred_at,
            )
        )
    return events


def map_history_entry(
    entry: dict[str, Any],
    label_names: Mapping[str, str] | None = None,
    blocker_aliases: Mapping[str, str] | None = None,
) -> list[SourceEvent]:
    """One issue-history entry → 0..n SourceEvents.

    Raw label changes, blocked-side relation changes and parent changes.
    Blocked is decided at read time from these (ADR-0011). State moves come
    from the state spans, not from here: Linear rewrites an entry in place
    when changes come quickly, and a rewritten move is lost (ADR-0035).
    """
    occurred_at = datetime.fromisoformat(entry["createdAt"])
    return [
        *_label_events(entry, occurred_at, label_names or {}),
        *_relation_events(entry, occurred_at, blocker_aliases or {}),
        *_parent_events(entry, occurred_at),
    ]


def _changes_parent(entry: dict[str, Any]) -> bool:
    return entry.get("fromParentId") is not None or entry.get("toParentId") is not None


def _parent_events(entry: dict[str, Any], occurred_at: datetime) -> list[SourceEvent]:
    """A PARENT_CHANGED for an entry that moved the issue to another parent (or none)."""
    if not _changes_parent(entry):
        return []
    return [
        SourceEvent(
            external_id=f"{entry['id']}:parent",
            type=EventType.PARENT_CHANGED,
            occurred_at=occurred_at,
            detail=entry.get("toParentId"),
        )
    ]


def _born_parent_events(node: dict[str, Any], created_at: datetime) -> list[SourceEvent]:
    """The parent the issue was created with, as a PARENT_CHANGED at creation.

    The earliest parent change's from-parent, or the current parent when the
    parent never changed; nothing when the issue was created without one.
    """
    if history_incomplete(node):
        return []  # the earliest change, and so the creation parent, is unknown
    changes = sorted(
        (e for e in node["history"]["nodes"] if _changes_parent(e)),
        key=lambda e: datetime.fromisoformat(e["createdAt"]),
    )
    born = changes[0].get("fromParentId") if changes else (node.get("parent") or {}).get("id")
    if born is None:
        return []
    return [
        SourceEvent(
            external_id=f"{node['id']}:parent-born",
            type=EventType.PARENT_CHANGED,
            occurred_at=created_at,
            detail=born,
        )
    ]


def _event_type(from_state: dict[str, Any] | None, to_state: dict[str, Any]) -> EventType:
    from_type = from_state["type"] if from_state else None
    to_type = to_state["type"]
    if to_type == "started" and from_type != "started":
        return EventType.STARTED
    if to_type == "completed" and from_type != "completed":
        return EventType.COMPLETED
    return EventType.STATE_CHANGED
