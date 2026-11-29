import logging
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

import pytest

from app.domain.events.entities import EventType
from app.domain.sync.source import SourceEvent, SourcePerson
from app.domain.work_items.entities import Iteration, StateType, WorkItemPriority, WorkItemType
from app.infrastructure.connectors.jira import mapping
from app.infrastructure.connectors.jira.mapping import (
    JiraContext,
    map_epic,
    map_issue,
    map_project,
    state_type,
)

STATUSES = {
    "1": ("Backlog", "new"),
    "2": ("To Do", "new"),
    "3": ("In Progress", "indeterminate"),
    "4": ("Done", "done"),
}
CTX = JiraContext(
    site="acme.atlassian.net",
    statuses=STATUSES,
    sprint_field="customfield_10020",
    flagged_field="customfield_10021",
    epic_of={"10001": "10900"},
)
CREATED = "2026-11-02T10:15:30.123+0000"
CREATED_AT = datetime(2026, 11, 2, 10, 15, 30, 123000, tzinfo=UTC)


def _issue(status: str = "2", **fields: Any) -> dict[str, Any]:
    name, category = STATUSES[status]
    return {
        "id": "10001",
        "key": "OPS-1",
        "fields": {
            "summary": "Ship it",
            "status": {"id": status, "name": name, "statusCategory": {"key": category}},
            "issuetype": {"name": "Story", "subtask": False, "hierarchyLevel": 0},
            "project": {"id": "100"},
            "created": CREATED,
            "labels": [],
            **fields,
        },
    }


def _history(hid: str, created: str, *items: dict[str, Any]) -> dict[str, Any]:
    return {"id": hid, "created": created, "items": list(items)}


def _status(frm: str, to: str) -> dict[str, Any]:
    return {
        "field": "status",
        "fieldId": "status",
        "from": frm,
        "fromString": STATUSES[frm][0],
        "to": to,
        "toString": STATUSES[to][0],
    }


def _by_id(events: tuple[SourceEvent, ...]) -> dict[str, SourceEvent]:
    return {e.external_id: e for e in events}


def test_maps_project_to_team() -> None:
    team = map_project({"id": "100", "name": "Operations"})

    assert team.external_id == "100"
    assert team.name == "Operations"


def test_maps_epic_to_project_on_its_jira_project() -> None:
    project = map_epic(
        {"id": "10900", "key": "OPS-9", "fields": {"summary": "Q4", "project": {"id": "100"}}}
    )

    assert project.external_id == "10900"
    assert project.name == "Q4"
    assert project.team_external_ids == ("100",)


@pytest.mark.parametrize(
    ("name", "category", "expected"),
    [
        ("Backlog", "new", StateType.BACKLOG),
        ("Triage", "new", StateType.TRIAGE),
        ("To Do", "new", StateType.UNSTARTED),
        ("In Review", "indeterminate", StateType.STARTED),
        ("Done", "done", StateType.COMPLETED),
        ("Weird", "undefined", None),
    ],
)
def test_state_types_by_category(name: str, category: str, expected: StateType | None) -> None:
    assert state_type(name, category, None) is expected


def test_done_with_wont_do_resolution_cancels() -> None:
    assert state_type("Done", "done", "Won't Do") is StateType.CANCELED
    assert state_type("Done", "done", "Done") is StateType.COMPLETED


def test_done_category_status_named_wont_do_cancels() -> None:
    assert state_type("Won't Do", "done", None) is StateType.CANCELED


def test_jira_timestamp_without_offset_colon_parses_aware_utc() -> None:
    item = map_issue(_issue(), [], CTX)

    assert item.created_at == CREATED_AT
    assert item.created_at.utcoffset() is not None


@pytest.mark.parametrize(
    ("issuetype", "expected"),
    [
        ({"name": "Bug"}, WorkItemType.BUG),
        ({"name": "story"}, WorkItemType.STORY),
        ({"name": "Spike"}, WorkItemType.SPIKE),
        ({"name": "Task"}, WorkItemType.TASK),
        ({"name": "Sub-task"}, WorkItemType.TASK),
        ({"name": "Chore", "subtask": True}, WorkItemType.TASK),
        ({"name": "Story", "hierarchyLevel": 1}, WorkItemType.OTHER),
        ({"name": "Initiative"}, WorkItemType.OTHER),
    ],
)
def test_issue_types_map_and_epic_is_other(
    issuetype: dict[str, Any], expected: WorkItemType
) -> None:
    assert map_issue(_issue(issuetype=issuetype), [], CTX).type is expected


def test_epic_is_its_own_project_and_others_use_epic_of() -> None:
    epic = _issue(issuetype={"name": "Epic", "hierarchyLevel": 1})
    epic["id"] = "10900"
    other = _issue()
    other["id"] = "10002"

    assert map_issue(epic, [], CTX).project_external_id == "10900"
    assert map_issue(_issue(), [], CTX).project_external_id == "10900"
    assert map_issue(other, [], CTX).project_external_id is None


def test_priorities_map_and_unknown_warns_once(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(mapping, "_warned_priorities", set())
    expected = {
        "Highest": WorkItemPriority.URGENT,
        "Blocker": WorkItemPriority.URGENT,
        "Major": WorkItemPriority.HIGH,
        "Medium": WorkItemPriority.MEDIUM,
        "Trivial": WorkItemPriority.LOW,
    }
    for name, priority in expected.items():
        assert map_issue(_issue(priority={"name": name}), [], CTX).priority is priority
    assert map_issue(_issue(), [], CTX).priority is None

    with caplog.at_level(logging.WARNING):
        assert map_issue(_issue(priority={"name": "P0"}), [], CTX).priority is None
        map_issue(_issue(priority={"name": "P0"}), [], CTX)

    assert sum("P0" in r.message for r in caplog.records) == 1


def _sprint(sid: int, state: str, dated: bool = True) -> dict[str, Any]:
    sprint: dict[str, Any] = {"id": sid, "name": f"Sprint {sid}", "state": state}
    if dated:
        sprint |= {"startDate": "2026-11-02T00:00:00.000Z", "endDate": "2026-11-16T00:00:00.000Z"}
    return sprint


def test_active_sprint_is_the_iteration() -> None:
    sprints = [_sprint(1, "closed"), _sprint(2, "active"), _sprint(3, "future")]
    item = map_issue(_issue(customfield_10020=sprints), [], CTX)

    assert item.iteration == Iteration(
        external_id="2",
        name="Sprint 2",
        starts_at=datetime(2026, 11, 2, tzinfo=UTC),
        ends_at=datetime(2026, 11, 16, tzinfo=UTC),
    )


def test_future_then_last_dated_sprint_is_the_fallback() -> None:
    future = [_sprint(1, "closed"), _sprint(2, "future"), _sprint(3, "future", dated=False)]
    closed = [_sprint(1, "closed"), _sprint(2, "closed"), _sprint(3, "future", dated=False)]

    assert map_issue(_issue(customfield_10020=future), [], CTX).iteration.external_id == "2"  # type: ignore[union-attr]
    assert map_issue(_issue(customfield_10020=closed), [], CTX).iteration.external_id == "2"  # type: ignore[union-attr]
    assert map_issue(_issue(customfield_10020=None), [], CTX).iteration is None


def test_malformed_sprint_entries_are_skipped_not_fatal() -> None:
    dated = {"startDate": "2026-11-02T00:00:00.000Z", "endDate": "2026-11-16T00:00:00.000Z"}
    sprints = ["not-a-dict", {"name": "No id", "state": "active", **dated}, _sprint(2, "future")]

    item = map_issue(_issue(customfield_10020=sprints), [], CTX)

    assert item.iteration is not None
    assert item.iteration.external_id == "2"


def test_no_sprint_field_means_no_iteration() -> None:
    item = map_issue(
        _issue(customfield_10020=[_sprint(1, "active")]), [], replace(CTX, sprint_field=None)
    )

    assert item.iteration is None


def test_hidden_email_keeps_assignee() -> None:
    item = map_issue(_issue(assignee={"accountId": "acc-1", "displayName": "Ana Lima"}), [], CTX)

    assert item.assignee == SourcePerson(external_id="acc-1", name="Ana Lima", email=None)


def test_assignee_with_email_is_capped() -> None:
    long_email = "a" * 400 + "@x.io"
    item = map_issue(
        _issue(
            assignee={"accountId": "acc-1", "displayName": "Ana Lima", "emailAddress": long_email}
        ),
        [],
        CTX,
    )

    assert item.assignee is not None
    assert item.assignee.email == long_email[:320]


def test_assignee_without_display_name_is_unassigned() -> None:
    blank = _issue(assignee={"accountId": "acc-1", "displayName": " "})
    no_id = _issue(assignee={"displayName": "Ana Lima"})

    assert map_issue(blank, [], CTX).assignee is None
    assert map_issue(no_id, [], CTX).assignee is None


def test_item_fields() -> None:
    item = map_issue(_issue(labels=["infra"], parent={"id": "10500"}), [], CTX)

    assert item.external_id == "10001"
    assert item.key == "OPS-1"
    assert item.title == "Ship it"
    assert item.state == "To Do"
    assert item.state_type is StateType.UNSTARTED
    assert item.team_external_id == "100"
    assert item.url == "https://acme.atlassian.net/browse/OPS-1"
    assert item.labels == ("infra",)
    assert item.parent_external_id == "10500"


def test_transition_into_progress_emits_started_with_types() -> None:
    item = map_issue(
        _issue(status="3"), [_history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "3"))], CTX
    )
    event = _by_id(item.events)["h1:status"]

    assert event.type is EventType.STARTED
    assert event.occurred_at == datetime(2026, 11, 3, 9, tzinfo=UTC)
    assert (event.from_state, event.to_state) == ("To Do", "In Progress")
    assert (event.from_state_type, event.to_state_type) == (StateType.UNSTARTED, StateType.STARTED)
    assert "10001:started" not in _by_id(item.events)


def test_move_back_emits_stopped() -> None:
    changelog = [
        _history("h2", "2026-11-04T09:00:00.000+0000", _status("3", "2")),
        _history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "3")),
    ]
    events = _by_id(map_issue(_issue(), changelog, CTX).events)

    assert events["h2:status"].type is EventType.STATE_CHANGED
    assert events["h2:stopped"].type is EventType.STOPPED
    assert "h1:stopped" not in events


def _resolution(to: str | None, frm: str | None = None) -> dict[str, Any]:
    return {"field": "resolution", "fieldId": "resolution", "fromString": frm, "toString": to}


def test_cancel_transition_emits_canceled_not_completed() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "3")),
        _history("h2", "2026-11-04T09:00:00.000+0000", _status("3", "4"), _resolution("Won't Do")),
    ]
    events = _by_id(
        map_issue(_issue(status="4", resolution={"name": "Won't Do"}), changelog, CTX).events
    )

    assert events["h2:status"].type is EventType.STATE_CHANGED
    assert events["h2:status"].to_state_type is StateType.CANCELED
    assert events["h2:canceled"].type is EventType.CANCELED
    assert events["h2:stopped"].type is EventType.STOPPED
    assert not any(e.type is EventType.COMPLETED for e in events.values())


def test_last_status_change_falls_back_to_current_resolution() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "4")),
        _history("h2", "2026-11-04T09:00:00.000+0000", _status("4", "3")),
        _history("h3", "2026-11-05T09:00:00.000+0000", _status("3", "4")),
    ]
    events = _by_id(
        map_issue(_issue(status="4", resolution={"name": "Duplicate"}), changelog, CTX).events
    )

    assert events["h1:status"].to_state_type is StateType.COMPLETED
    assert events["h3:status"].to_state_type is StateType.CANCELED
    assert events["h3:canceled"].type is EventType.CANCELED


def test_reopen_from_done_emits_started() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "4"), _resolution("Done")),
        _history(
            "h2", "2026-11-04T09:00:00.000+0000", _status("4", "3"), _resolution(None, "Done")
        ),
    ]
    events = _by_id(map_issue(_issue(status="3"), changelog, CTX).events)

    assert events["h1:status"].type is EventType.COMPLETED
    assert events["h2:status"].type is EventType.STARTED
    assert events["h2:status"].from_state_type is StateType.COMPLETED


def test_born_in_progress_starts_at_creation() -> None:
    born = _by_id(map_issue(_issue(status="3"), [], CTX).events)
    via_history = _by_id(
        map_issue(
            _issue(), [_history("h1", "2026-11-03T09:00:00.000+0000", _status("3", "2"))], CTX
        ).events
    )

    assert born["10001:created"].type is EventType.CREATED
    assert born["10001:created"].occurred_at == CREATED_AT
    assert born["10001:started"].type is EventType.STARTED
    assert born["10001:started"].occurred_at == CREATED_AT
    assert via_history["10001:started"].type is EventType.STARTED


def test_born_done_is_created_done() -> None:
    events = _by_id(map_issue(_issue(status="4", resolution={"name": "Done"}), [], CTX).events)

    assert events["10001:created-done"].type is EventType.COMPLETED
    assert events["10001:created-done"].occurred_at == CREATED_AT


def test_born_canceled_is_canceled_at_creation() -> None:
    events = _by_id(map_issue(_issue(status="4", resolution={"name": "Won't Do"}), [], CTX).events)

    assert events["10001:created-canceled"].type is EventType.CANCELED
    assert events["10001:created-canceled"].occurred_at == CREATED_AT
    assert "10001:created-done" not in events


def _labels(frm: str, to: str) -> dict[str, Any]:
    return {"field": "labels", "fieldId": "labels", "fromString": frm, "toString": to}


def test_label_diff_emits_added_and_removed() -> None:
    changelog = [_history("h1", "2026-11-03T09:00:00.000+0000", _labels("a b", "b c"))]
    events = _by_id(map_issue(_issue(labels=["b", "c"]), changelog, CTX).events)

    assert events["h1:label-added:c"].type is EventType.LABEL_ADDED
    assert events["h1:label-added:c"].detail == "c"
    assert events["h1:label-removed:a"].type is EventType.LABEL_REMOVED
    assert "h1:label-added:b" not in events


def test_born_labels() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _labels("old", "")),
        _history("h2", "2026-11-04T09:00:00.000+0000", _labels("", "added")),
    ]
    events = _by_id(map_issue(_issue(labels=["kept", "added"]), changelog, CTX).events)
    born = {k: e for k, e in events.items() if ":label-born:" in k}

    assert set(born) == {"10001:label-born:kept", "10001:label-born:old"}
    assert all(
        e.type is EventType.LABEL_ADDED and e.occurred_at == CREATED_AT for e in born.values()
    )


def _flag(on: bool) -> dict[str, Any]:
    value = "Impediment" if on else None
    return {
        "field": "Flagged",
        "fieldId": "customfield_10021",
        "fromString": None if on else "Impediment",
        "toString": value,
    }


def test_flagged_emits_blocked_and_unblocked() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _flag(True)),
        _history("h2", "2026-11-04T09:00:00.000+0000", _flag(False)),
    ]
    events = _by_id(map_issue(_issue(), changelog, CTX).events)

    assert events["h1:flagged"].type is EventType.BLOCKED
    assert events["h2:flagged"].type is EventType.UNBLOCKED
    assert "10001:flagged-born" not in events


def test_flagged_without_history_is_born_blocked() -> None:
    flagged = _issue(customfield_10021=[{"value": "Impediment"}])
    events = _by_id(map_issue(flagged, [], CTX).events)
    first_unflag = _by_id(
        map_issue(
            _issue(), [_history("h1", "2026-11-03T09:00:00.000+0000", _flag(False))], CTX
        ).events
    )

    assert events["10001:flagged-born"].type is EventType.BLOCKED
    assert events["10001:flagged-born"].occurred_at == CREATED_AT
    assert "10001:flagged-born" in first_unflag
    assert "10001:flagged-born" not in _by_id(map_issue(_issue(), [], CTX).events)


def _link(
    to: str | None = None, frm: str | None = None, wording: str = "is blocked by"
) -> dict[str, Any]:
    return {
        "field": "Link",
        "fieldId": "issuelinks",
        "from": frm,
        "fromString": f"This issue {wording} {frm}" if frm else None,
        "to": to,
        "toString": f"This issue {wording} {to}" if to else None,
    }


def test_blocked_by_link_emits_blocker_events() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _link(to="OPS-2")),
        _history("h2", "2026-11-04T09:00:00.000+0000", _link(frm="OPS-2")),
    ]
    events = _by_id(map_issue(_issue(), changelog, CTX).events)

    assert events["h1:blocker:added:OPS-2"].type is EventType.BLOCKER_ADDED
    assert events["h1:blocker:added:OPS-2"].detail == "OPS-2"
    assert events["h2:blocker:removed:OPS-2"].type is EventType.BLOCKER_CLEARED
    assert events["h2:blocker:removed:OPS-2"].detail == "OPS-2"


def test_relates_link_is_ignored() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _link(to="OPS-2", wording="relates to"))
    ]
    events = map_issue(_issue(), changelog, CTX).events

    assert [e.external_id for e in events] == ["10001:created"]


def test_unknown_fields_are_ignored_silently(caplog: pytest.LogCaptureFixture) -> None:
    item = {"field": "description", "fieldId": "description", "fromString": "a", "toString": "b"}
    with caplog.at_level(logging.WARNING):
        events = map_issue(
            _issue(), [_history("h1", "2026-11-03T09:00:00.000+0000", item)], CTX
        ).events

    assert [e.external_id for e in events] == ["10001:created"]
    assert caplog.records == []


def _parent(frm: str | None, to: str | None) -> dict[str, Any]:
    return {"field": "IssueParentAssociation", "fieldId": "parent", "from": frm, "to": to}


def test_parent_change_and_born_parent() -> None:
    changelog = [_history("h1", "2026-11-03T09:00:00.000+0000", _parent("10500", "10600"))]
    events = _by_id(map_issue(_issue(parent={"id": "10600"}), changelog, CTX).events)
    unchanged = _by_id(map_issue(_issue(parent={"id": "10600"}), [], CTX).events)
    orphan = _by_id(map_issue(_issue(), [], CTX).events)

    assert events["h1:parent"].type is EventType.PARENT_CHANGED
    assert events["h1:parent"].detail == "10600"
    assert events["10001:parent-born"].detail == "10500"
    assert events["10001:parent-born"].occurred_at == CREATED_AT
    assert unchanged["10001:parent-born"].detail == "10600"
    assert "10001:parent-born" not in orphan


def test_event_ids_are_deterministic() -> None:
    changelog = [
        _history("h1", "2026-11-03T09:00:00.000+0000", _status("2", "3"), _labels("", "x")),
        _history("h2", "2026-11-04T09:00:00.000+0000", _flag(True), _link(to="OPS-2")),
    ]
    issue = _issue(status="3", labels=["x"])

    first = [e.external_id for e in map_issue(issue, changelog, CTX).events]
    second = [e.external_id for e in map_issue(issue, list(reversed(changelog)), CTX).events]

    assert first == second
    assert len(first) == len(set(first))


def test_completed_at_only_for_delivered() -> None:
    resolved = "2026-11-05T09:00:00.000+0000"
    done = map_issue(
        _issue(status="4", resolution={"name": "Done"}, resolutiondate=resolved), [], CTX
    )
    canceled = map_issue(
        _issue(status="4", resolution={"name": "Won't Do"}, resolutiondate=resolved), [], CTX
    )

    assert done.completed_at == datetime(2026, 11, 5, 9, tzinfo=UTC)
    assert canceled.state_type is StateType.CANCELED
    assert canceled.completed_at is None
