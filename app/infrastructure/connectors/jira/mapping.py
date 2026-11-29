"""Translate Jira Cloud REST v3 issues and changelogs into platform-neutral Source* types.

Jira specifics (field ids, status categories, changelog item shapes) stop
here. The events have exactly the shapes the Linear mapper emits, so every
metric reads the same for both trackers.
"""

import logging
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.domain.events.entities import EventType
from app.domain.sync.source import (
    SourceEvent,
    SourcePerson,
    SourceProject,
    SourceTeam,
    SourceWorkItem,
)
from app.domain.work_items.entities import Iteration, StateType, WorkItemPriority, WorkItemType
from app.infrastructure.connectors.people import _EMAIL_MAX, _NAME_MAX, _detail, _readable_name

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class JiraContext:
    """Site-wide lookups the mapper needs beside one issue's payload."""

    site: str
    statuses: Mapping[str, tuple[str, str]]  # status id -> (name, statusCategory.key)
    sprint_field: str | None  # e.g. "customfield_10020"
    flagged_field: str | None  # e.g. "customfield_10021"
    epic_of: Mapping[str, str]  # issue id -> its epic's issue id


# ponytail: a built-in list, so a team's custom cancel resolution reads as
# delivered; upgrade path: a Jira credential setting.
CANCELED_NAMES = frozenset(
    {
        "won't do",
        "wont do",
        "won't fix",
        "duplicate",
        "cannot reproduce",
        "declined",
        "canceled",
        "cancelled",
        "abandoned",
        "obsolete",
        "rejected",
    }
)


def map_project(node: dict[str, Any]) -> SourceTeam:
    """A Jira project is an Atlas team."""
    return SourceTeam(external_id=str(node["id"]), name=node["name"])


def map_epic(node: dict[str, Any]) -> SourceProject:
    """A Jira epic is an Atlas project, on its Jira project's team."""
    fields = node["fields"]
    return SourceProject(
        external_id=str(node["id"]),
        name=fields["summary"],
        team_external_ids=(str(fields["project"]["id"]),),
    )


def state_type(status_name: str, category_key: str, resolution: str | None) -> StateType | None:
    """The domain category of a Jira status; None for an unknown category."""
    name = status_name.casefold()
    if category_key == "new":
        if "triage" in name:
            return StateType.TRIAGE
        return StateType.BACKLOG if "backlog" in name else StateType.UNSTARTED
    if category_key == "indeterminate":
        return StateType.STARTED
    if category_key == "done":
        canceled = name in CANCELED_NAMES or (resolution or "").casefold() in CANCELED_NAMES
        return StateType.CANCELED if canceled else StateType.COMPLETED
    return None


def _time(value: str) -> datetime:
    # Jira writes "+0000" (no colon); fromisoformat reads it on Python 3.11+.
    return datetime.fromisoformat(value)


# --- item fields ------------------------------------------------------------

_TYPES = {
    "bug": WorkItemType.BUG,
    "story": WorkItemType.STORY,
    "spike": WorkItemType.SPIKE,
    "task": WorkItemType.TASK,
    "sub-task": WorkItemType.TASK,
    "subtask": WorkItemType.TASK,
}


def _is_epic(fields: dict[str, Any]) -> bool:
    return (fields.get("issuetype") or {}).get("hierarchyLevel") == 1


def _type(fields: dict[str, Any]) -> WorkItemType:
    issuetype = fields.get("issuetype") or {}
    if _is_epic(fields):
        return WorkItemType.OTHER
    if issuetype.get("subtask"):
        return WorkItemType.TASK
    return _TYPES.get(str(issuetype.get("name") or "").casefold(), WorkItemType.OTHER)


# ponytail: only the current priority is stored, as for Linear.
_PRIORITIES = {
    "highest": WorkItemPriority.URGENT,
    "blocker": WorkItemPriority.URGENT,
    "critical": WorkItemPriority.URGENT,
    "high": WorkItemPriority.HIGH,
    "major": WorkItemPriority.HIGH,
    "medium": WorkItemPriority.MEDIUM,
    "low": WorkItemPriority.LOW,
    "lowest": WorkItemPriority.LOW,
    "minor": WorkItemPriority.LOW,
    "trivial": WorkItemPriority.LOW,
}
# ponytail: warned once per name per process, as the Linear mapper.
_warned_priorities: set[str] = set()


def _priority(fields: dict[str, Any]) -> WorkItemPriority | None:
    name = (fields.get("priority") or {}).get("name")
    if not name:
        return None
    priority = _PRIORITIES.get(str(name).casefold())
    if priority is None:
        _warn_unknown_priority(str(name))
    return priority


def _warn_unknown_priority(name: str) -> None:
    if name not in _warned_priorities:
        _warned_priorities.add(name)
        logger.warning("Ignoring unknown Jira priority %r", name)


def _iteration(fields: dict[str, Any], ctx: JiraContext) -> Iteration | None:
    """The active sprint, else the last dated future one, else the last dated one."""
    if ctx.sprint_field is None:
        return None
    # A malformed entry (not an object, or no id) is skipped: raising would drop
    # the whole issue, and a dropped issue is pruned.
    dated = [
        s
        for s in fields.get(ctx.sprint_field) or ()
        if isinstance(s, dict)
        and s.get("id") is not None
        and s.get("startDate")
        and s.get("endDate")
    ]
    active = [s for s in dated if s.get("state") == "active"]
    future = [s for s in dated if s.get("state") == "future"]
    picked = active[:1] or future[-1:] or dated[-1:]
    if not picked:
        return None
    sprint = picked[0]
    return Iteration(
        external_id=str(sprint["id"]),
        name=sprint.get("name") or f"Sprint {sprint['id']}",
        starts_at=_time(sprint["startDate"]),
        ends_at=_time(sprint["endDate"]),
    )


def _assignee(fields: dict[str, Any]) -> SourcePerson | None:
    # A missing id or blank name reads as unassigned; emailAddress is hidden
    # by Jira's privacy settings more often than not.
    user = fields.get("assignee") or {}
    user_id, name, email = user.get("accountId"), user.get("displayName"), user.get("emailAddress")
    if not user_id or not str(name or "").strip():
        return None
    return SourcePerson(
        external_id=str(user_id),
        name=_readable_name(str(name))[:_NAME_MAX],
        email=str(email)[:_EMAIL_MAX] if email else None,
    )


def _resolution(fields: dict[str, Any]) -> str | None:
    return (fields.get("resolution") or {}).get("name")


def _current_state_type(fields: dict[str, Any]) -> StateType | None:
    status = fields["status"]
    category = (status.get("statusCategory") or {}).get("key", "")
    return state_type(status["name"], category, _resolution(fields))


def map_issue(
    node: dict[str, Any], changelog: list[dict[str, Any]], ctx: JiraContext
) -> SourceWorkItem:
    fields = node["fields"]
    histories = sorted(changelog, key=lambda h: _time(h["created"]))
    current_type = _current_state_type(fields)
    resolved = fields.get("resolutiondate")
    issue_id = str(node["id"])
    return SourceWorkItem(
        external_id=issue_id,
        key=node["key"],
        title=fields["summary"],
        type=_type(fields),
        state=fields["status"]["name"],
        state_type=current_type,
        labels=tuple(_detail(label) for label in fields.get("labels") or ()),
        parent_external_id=(fields.get("parent") or {}).get("id"),
        assignee=_assignee(fields),
        team_external_id=str(fields["project"]["id"]),
        project_external_id=issue_id if _is_epic(fields) else ctx.epic_of.get(issue_id),
        created_at=_time(fields["created"]),
        completed_at=_time(resolved) if resolved and current_type is StateType.COMPLETED else None,
        events=tuple(_events(node, histories, ctx)),
        url=f"https://{ctx.site}/browse/{node['key']}",
        priority=_priority(fields),
        iteration=_iteration(fields, ctx),
    )


# --- changelog --------------------------------------------------------------

# Changelog fields Atlas reads, by casefolded fieldId or field name; any
# other field is ignored silently (Jira logs many Atlas doesn't use).
_KINDS = {
    "status": "status",
    "resolution": "resolution",
    "labels": "labels",
    "link": "link",
    "issuelinks": "link",
    "parent": "parent",
    "issueparentassociation": "parent",
    "epic link": "parent",
}


def _kind(item: dict[str, Any], ctx: JiraContext) -> str | None:
    field_id = str(item.get("fieldId") or "").casefold()
    field = str(item.get("field") or "").casefold()
    if field == "flagged" or (ctx.flagged_field and field_id == ctx.flagged_field.casefold()):
        return "flagged"
    return _KINDS.get(field_id) or _KINDS.get(field)


def _items(history: dict[str, Any], kind: str, ctx: JiraContext) -> list[dict[str, Any]]:
    return [i for i in history.get("items") or () if _kind(i, ctx) == kind]


def _events(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext
) -> list[SourceEvent]:
    created_at = _time(node["fields"]["created"])
    events = [
        *_initial_events(node, histories, ctx, created_at),
        *_born_label_events(node, histories, ctx, created_at),
        *_born_flag_events(node, histories, ctx, created_at),
        *_born_parent_events(node, histories, ctx, created_at),
    ]
    last_status = next((h for h in reversed(histories) if _items(h, "status", ctx)), None)
    current_resolution = _resolution(node["fields"])
    for history in histories:
        fallback = current_resolution if history is last_status else None
        events.extend(_status_events(history, ctx, fallback))
        events.extend(_label_events(history, ctx))
        events.extend(_flag_events(history, ctx))
        events.extend(_link_events(history, ctx))
        events.extend(_parent_events(history, ctx))
    return events


# Events implied by the state type an issue was created in, as Linear's
# _BORN_IN: born started → STARTED at creation; born completed → COMPLETED
# at creation (read as a record, not flow).
_BORN_IN = {
    StateType.STARTED: ("started", EventType.STARTED),
    StateType.COMPLETED: ("created-done", EventType.COMPLETED),
    # Linear stamps canceledAt; Jira has nothing like it, so an issue closed
    # undelivered at creation needs its CANCELED here.
    StateType.CANCELED: ("created-canceled", EventType.CANCELED),
}


def _status_type(status_id: object, ctx: JiraContext, resolution: str | None) -> StateType | None:
    status = ctx.statuses.get(str(status_id))
    return state_type(status[0], status[1], resolution) if status else None


def _initial_state_type(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext
) -> StateType | None:
    """The earliest status change's from-status, else the current status."""
    for history in histories:
        for item in _items(history, "status", ctx):
            return _status_type(item.get("from"), ctx, None)
    return _current_state_type(node["fields"])


def _initial_events(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext, created_at: datetime
) -> list[SourceEvent]:
    issue_id = node["id"]
    events = [
        SourceEvent(
            external_id=f"{issue_id}:created", type=EventType.CREATED, occurred_at=created_at
        )
    ]
    initial = _initial_state_type(node, histories, ctx)
    implied = _BORN_IN.get(initial) if initial else None
    if implied is not None:
        suffix, event_type = implied
        events.append(
            SourceEvent(external_id=f"{issue_id}:{suffix}", type=event_type, occurred_at=created_at)
        )
    return events


def _history_resolution(
    history: dict[str, Any], ctx: JiraContext
) -> tuple[str | None, str | None] | None:
    """The (from, to) resolution set in this history; None when it sets none."""
    for item in _items(history, "resolution", ctx):
        return item.get("fromString"), item.get("toString")
    return None


def _event_type(from_type: StateType | None, to_type: StateType | None) -> EventType:
    if to_type is StateType.STARTED and from_type is not StateType.STARTED:
        return EventType.STARTED
    if to_type is StateType.COMPLETED and from_type is not StateType.COMPLETED:
        return EventType.COMPLETED
    return EventType.STATE_CHANGED


def _status_events(
    history: dict[str, Any], ctx: JiraContext, fallback_resolution: str | None
) -> list[SourceEvent]:
    """A status change; leaving progress adds STOPPED, entering canceled adds CANCELED."""
    items = _items(history, "status", ctx)
    if not items:
        return []
    item, hid, occurred_at = items[0], history["id"], _time(history["created"])
    resolution = _history_resolution(history, ctx)
    from_resolution, to_resolution = resolution or (None, fallback_resolution)
    from_type = _status_type(item.get("from"), ctx, from_resolution)
    to_type = _status_type(item.get("to"), ctx, to_resolution)
    events = [
        SourceEvent(
            external_id=f"{hid}:status",
            type=_event_type(from_type, to_type),
            occurred_at=occurred_at,
            from_state=item.get("fromString"),
            to_state=item.get("toString"),
            from_state_type=from_type,
            to_state_type=to_type,
        )
    ]
    if from_type is StateType.STARTED and to_type not in (StateType.STARTED, StateType.COMPLETED):
        events.append(SourceEvent(f"{hid}:stopped", EventType.STOPPED, occurred_at))
    if to_type is StateType.CANCELED and from_type is not StateType.CANCELED:
        events.append(SourceEvent(f"{hid}:canceled", EventType.CANCELED, occurred_at))
    return events


def _label_set(value: object) -> set[str]:
    return set(str(value or "").split())


# ponytail: a label event stores the label's name, as for Linear; Jira
# labels have no id, so a renamed label is a remove plus an add anyway.
def _label_events(history: dict[str, Any], ctx: JiraContext) -> list[SourceEvent]:
    events: list[SourceEvent] = []
    occurred_at = _time(history["created"])
    for item in _items(history, "labels", ctx):
        before, after = _label_set(item.get("fromString")), _label_set(item.get("toString"))
        for suffix, event_type, names in (
            ("label-added", EventType.LABEL_ADDED, after - before),
            ("label-removed", EventType.LABEL_REMOVED, before - after),
        ):
            events.extend(
                SourceEvent(
                    external_id=f"{history['id']}:{suffix}:{name}",
                    type=event_type,
                    occurred_at=occurred_at,
                    detail=_detail(name),
                )
                for name in sorted(names)
            )
    return events


def _first_label_mentions(histories: Iterable[dict[str, Any]], ctx: JiraContext) -> dict[str, bool]:
    """Each label's first history mention: True = an add, False = a removal."""
    first_was_add: dict[str, bool] = {}
    for history in histories:
        for item in _items(history, "labels", ctx):
            before, after = _label_set(item.get("fromString")), _label_set(item.get("toString"))
            for name in after - before:
                first_was_add.setdefault(name, True)
            for name in before - after:
                first_was_add.setdefault(name, False)
    return first_was_add


def _born_label_events(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext, created_at: datetime
) -> list[SourceEvent]:
    """LABEL_ADDED at creation for labels never added, or first seen removed."""
    first_was_add = _first_label_mentions(histories, ctx)
    born = {name for name in node["fields"].get("labels") or () if name not in first_was_add}
    born |= {name for name, was_add in first_was_add.items() if not was_add}
    return [
        SourceEvent(
            external_id=f"{node['id']}:label-born:{name}",
            type=EventType.LABEL_ADDED,
            occurred_at=created_at,
            detail=_detail(name),
        )
        for name in sorted(born)
    ]


def _flag_events(history: dict[str, Any], ctx: JiraContext) -> list[SourceEvent]:
    """The Flagged field set → BLOCKED, cleared → UNBLOCKED."""
    items = _items(history, "flagged", ctx)
    if not items:
        return []
    event_type = EventType.BLOCKED if items[-1].get("toString") else EventType.UNBLOCKED
    return [SourceEvent(f"{history['id']}:flagged", event_type, _time(history["created"]))]


def _born_flag_events(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext, created_at: datetime
) -> list[SourceEvent]:
    """BLOCKED at creation when the issue was created flagged.

    Flagged now with no flag history, or the first flag change clears it.
    """
    first = next((i for h in histories for i in _items(h, "flagged", ctx)), None)
    if first is not None:
        born = bool(first.get("fromString")) and not first.get("toString")
    else:
        born = bool(ctx.flagged_field and node["fields"].get(ctx.flagged_field))
    if not born:
        return []
    return [SourceEvent(f"{node['id']}:flagged-born", EventType.BLOCKED, created_at)]


# ponytail: English link wording; upgrade path: match the `Blocks` link type id.
_BLOCKED_BY = "This issue is blocked by"


_LINK_CHANGES = (
    ("to", "toString", EventType.BLOCKER_ADDED, "added"),
    ("from", "fromString", EventType.BLOCKER_CLEARED, "removed"),
)


def _link_events(history: dict[str, Any], ctx: JiraContext) -> list[SourceEvent]:
    """A "blocked by" link added/removed → BLOCKER_ADDED/CLEARED; detail = the blocker key."""
    occurred_at = _time(history["created"])
    return [
        SourceEvent(
            external_id=f"{history['id']}:blocker:{suffix}:{item[key]}",
            type=event_type,
            occurred_at=occurred_at,
            detail=_detail(str(item[key])),
        )
        for item in _items(history, "link", ctx)
        for key, text, event_type, suffix in _LINK_CHANGES
        if item.get(key) and str(item.get(text) or "").startswith(_BLOCKED_BY)
    ]


def _parent_events(history: dict[str, Any], ctx: JiraContext) -> list[SourceEvent]:
    """One PARENT_CHANGED per history (Jira may log Parent and Epic Link together)."""
    items = _items(history, "parent", ctx)
    if not items:
        return []
    to = items[0].get("to")
    return [
        SourceEvent(
            external_id=f"{history['id']}:parent",
            type=EventType.PARENT_CHANGED,
            occurred_at=_time(history["created"]),
            detail=_detail(str(to)) if to else None,
        )
    ]


def _born_parent_events(
    node: dict[str, Any], histories: list[dict[str, Any]], ctx: JiraContext, created_at: datetime
) -> list[SourceEvent]:
    """The earliest parent change's from-parent, else the current parent."""
    first = next((i for h in histories for i in _items(h, "parent", ctx)), None)
    born = (
        first.get("from") if first is not None else (node["fields"].get("parent") or {}).get("id")
    )
    if not born:
        return []
    return [
        SourceEvent(
            external_id=f"{node['id']}:parent-born",
            type=EventType.PARENT_CHANGED,
            occurred_at=created_at,
            detail=_detail(str(born)),
        )
    ]
