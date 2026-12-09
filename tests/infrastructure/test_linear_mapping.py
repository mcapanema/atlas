# tests/infrastructure/test_linear_mapping.py
import logging
from datetime import UTC, datetime
from typing import Any

import pytest

from app.domain.events.entities import EventType
from app.domain.sync.source import SourceEvent, SourcePerson
from app.domain.work_items.entities import Iteration, StateType, WorkItemPriority
from app.infrastructure.connectors.linear import mapping
from app.infrastructure.connectors.linear.mapping import (
    HISTORY_PAGE_SIZE,
    map_history_entry,
    map_issue,
    map_project,
    map_team,
)


def test_map_team() -> None:
    team = map_team({"id": "t1", "name": "Platform"})

    assert team.external_id == "t1"
    assert team.name == "Platform"


def test_map_project_keeps_every_team_in_order() -> None:
    project = map_project(
        {"id": "p1", "name": "Q3 Launch", "teams": {"nodes": [{"id": "t1"}, {"id": "t2"}]}}
    )
    teamless = map_project({"id": "p2", "name": "Q3 Launch", "teams": {"nodes": []}})

    assert project.external_id == "p1"
    assert project.team_external_ids == ("t1", "t2")
    assert teamless.team_external_ids == ()


def _entry(
    from_type: str | None, to_type: str, from_name: str = "From", to_name: str = "To"
) -> dict[str, Any]:
    return {
        "id": "h1",
        "createdAt": "2026-07-02T09:00:00.000Z",
        "fromState": {"name": from_name, "type": from_type} if from_type else None,
        "toState": {"name": to_name, "type": to_type},
    }


CREATED_AT = "2026-07-01T10:00:00.000Z"
MOVED_AT = "2026-07-02T09:00:00.000Z"


def _spans(*spans: tuple[str, str, str | None], more: bool = False) -> dict[str, Any]:
    """A stateHistory connection from (startedAt, state name, state type); type None = deleted."""
    return {
        "nodes": [
            {"startedAt": at, "state": {"name": name, "type": kind} if kind else None}
            for at, name, kind in spans
        ],
        "pageInfo": {"hasNextPage": more, "endCursor": "s1" if more else None},
    }


def _moves(
    from_type: str, to_type: str, from_name: str = "From", to_name: str = "To"
) -> list[SourceEvent]:
    """The move (and STOPPED) events of an issue created in one state and moved once."""
    node = {
        **ISSUE_NODE,
        "stateHistory": _spans((CREATED_AT, from_name, from_type), (MOVED_AT, to_name, to_type)),
    }
    return [
        e for e in map_issue(node).events if e.to_state is not None or e.type is EventType.STOPPED
    ]


def test_move_entering_started_is_started() -> None:
    [event] = _moves("backlog", "started", "Backlog", "In Progress")

    assert event.type is EventType.STARTED
    assert event.from_state == "Backlog"
    assert event.to_state == "In Progress"
    assert event.occurred_at == datetime(2026, 7, 2, 9, 0, tzinfo=UTC)
    assert event.external_id == f"i1:span:{MOVED_AT}"


def test_move_within_started_is_state_changed() -> None:
    [event] = _moves("started", "started", "In Progress", "In Review")

    assert event.type is EventType.STATE_CHANGED


def test_move_entering_completed_is_completed() -> None:
    [event] = _moves("started", "completed")

    assert event.type is EventType.COMPLETED


def test_history_entry_without_to_state_is_skipped() -> None:
    entry = {
        "id": "h2",
        "createdAt": "2026-07-02T10:00:00.000Z",
        "fromState": None,
        "toState": None,
    }

    assert map_history_entry(entry) == []


def _label_entry(added: list[str], removed: list[str]) -> dict[str, Any]:
    return {
        "id": "h9",
        "createdAt": "2026-07-02T11:00:00.000Z",
        "fromState": None,
        "toState": None,
        "addedLabelIds": added,
        "removedLabelIds": removed,
    }


ISSUE_NODE: dict[str, Any] = {
    "id": "i1",
    "title": "Fix login",
    "createdAt": "2026-07-01T10:00:00.000Z",
    "state": {"name": "In Progress", "type": "started"},
    "team": {"id": "t1"},
    "project": None,
    "history": {
        "nodes": [
            {
                "id": "h1",
                "createdAt": "2026-07-02T09:00:00.000Z",
                "fromState": {"name": "Backlog", "type": "backlog"},
                "toState": {"name": "In Progress", "type": "started"},
            },
            {  # an assignment-only entry — must be skipped
                "id": "h2",
                "createdAt": "2026-07-02T10:00:00.000Z",
                "fromState": None,
                "toState": None,
            },
        ]
    },
    # Moves come from the spans; the h1 history entry above carries the same
    # move and must not add a second one.
    "stateHistory": _spans(
        (CREATED_AT, "Backlog", "backlog"), (MOVED_AT, "In Progress", "started")
    ),
}


def test_map_issue_carries_url() -> None:
    node = {**ISSUE_NODE, "url": "https://linear.app/acme/issue/ENG-1/fix-login"}

    assert map_issue(node).url == "https://linear.app/acme/issue/ENG-1/fix-login"


def test_map_issue_without_url_key_has_none() -> None:
    assert map_issue(ISSUE_NODE).url is None


def test_map_issue_carries_assignee_person() -> None:
    node = {**ISSUE_NODE, "assignee": {"id": "u1", "name": "Ada Lovelace", "email": "ada@x.io"}}

    assert map_issue(node).assignee == SourcePerson("u1", "Ada Lovelace", "ada@x.io")


@pytest.mark.parametrize(
    "user", [{"id": "u1", "name": "Ada"}, {"id": "u1", "name": "Ada", "email": None}]
)
def test_map_issue_assignee_without_email_has_none(user: dict[str, Any]) -> None:
    person = map_issue({**ISSUE_NODE, "assignee": user}).assignee

    assert person is not None
    assert person.email is None


def test_map_issue_unassigned_has_none() -> None:
    assert map_issue({**ISSUE_NODE, "assignee": None}).assignee is None
    assert map_issue(ISSUE_NODE).assignee is None  # key absent


@pytest.mark.parametrize(
    "assignee",
    [
        {},
        {"id": "u1"},
        {"name": "Ada"},
        {"id": "u1", "name": None},
        {"id": "u1", "name": ""},
        {"id": "u1", "name": "  "},
    ],
)
def test_map_issue_assignee_without_a_name_is_unassigned(assignee: dict[str, Any]) -> None:
    assert map_issue({**ISSUE_NODE, "assignee": assignee}).assignee is None


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        # Linear uses the email as the name when a user never set one.
        ("rafael.yoshida@rivio.com.br", "Rafael Yoshida"),
        ("mauro_falc@rivio.com.br", "Mauro Falc"),
        ("atendimento@rivio.com.br", "Atendimento"),
        # ...or a handle someone typed into the name field.
        ("milena.prokopowitsch", "Milena Prokopowitsch"),
        # Real names pass through untouched.
        ("Ada Lovelace", "Ada Lovelace"),
        ("Klayvem Guimarães Leal da Silva", "Klayvem Guimarães Leal da Silva"),
        ("Cher", "Cher"),
        ("Ana-Maria", "Ana-Maria"),
        # Nothing readable to derive: keep what Linear sent.
        ("@rivio.com.br", "@rivio.com.br"),
    ],
)
def test_map_issue_assignee_email_or_handle_reads_as_a_name(name: str, expected: str) -> None:
    node = {**ISSUE_NODE, "assignee": {"id": "u1", "name": name}}

    assert map_issue(node).assignee.name == expected  # type: ignore[union-attr]


def test_map_issue_truncates_long_assignee_name() -> None:
    name = "Ada " + "x" * 300
    node = {**ISSUE_NODE, "assignee": {"id": "u1", "name": name}}

    assert map_issue(node).assignee.name == name[:255]  # type: ignore[union-attr]


def test_map_issue_synthesizes_created_event_and_maps_history() -> None:
    item = map_issue(ISSUE_NODE)

    assert item.external_id == "i1"
    assert item.title == "Fix login"
    assert item.state == "In Progress"
    assert item.team_external_id == "t1"
    assert item.project_external_id is None
    assert item.created_at == datetime(2026, 7, 1, 10, 0, tzinfo=UTC)
    assert [e.type for e in item.events] == [EventType.CREATED, EventType.STARTED]
    assert item.events[0].external_id == "i1:created"
    assert item.events[0].occurred_at == item.created_at


def test_map_issue_with_project() -> None:
    node = {**ISSUE_NODE, "project": {"id": "p1"}}

    assert map_issue(node).project_external_id == "p1"


def test_map_issue_parses_completed_at() -> None:
    node = {**ISSUE_NODE, "completedAt": "2026-07-03T09:00:00.000Z"}

    assert map_issue(node).completed_at == datetime(2026, 7, 3, 9, 0, tzinfo=UTC)


def test_map_issue_without_completed_at_is_open() -> None:
    assert map_issue(ISSUE_NODE).completed_at is None  # key absent entirely
    assert map_issue({**ISSUE_NODE, "completedAt": None}).completed_at is None


def test_map_issue_at_history_cap_logs_truncation_warning(
    caplog: pytest.LogCaptureFixture,
) -> None:
    entries = [{**_entry("backlog", "started"), "id": f"h{i}"} for i in range(HISTORY_PAGE_SIZE)]
    more = {"hasNextPage": True, "endCursor": "c"}  # the data source couldn't page the rest
    node = {**ISSUE_NODE, "history": {"nodes": entries, "pageInfo": more}}

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        map_issue(node)

    assert any(
        "history is incomplete" in r.getMessage() and "i1" in r.getMessage() for r in caplog.records
    )


def test_map_issue_below_history_cap_does_not_warn(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        map_issue(ISSUE_NODE)

    assert not caplog.records


def test_span_move_leaving_started_also_emits_stopped() -> None:
    events = _moves("started", "backlog", "In Progress", "Backlog")

    assert [e.type for e in events] == [EventType.STATE_CHANGED, EventType.STOPPED]
    assert events[1].external_id == f"i1:span:{MOVED_AT}:stopped"
    assert events[1].occurred_at == datetime(2026, 7, 2, 9, 0, tzinfo=UTC)


def test_move_leaving_started_for_canceled_also_emits_stopped() -> None:
    events = _moves("started", "canceled", "In Progress", "Canceled")

    assert [e.type for e in events] == [EventType.STATE_CHANGED, EventType.STOPPED]


def test_move_leaving_unstarted_for_canceled_emits_no_stopped() -> None:
    [event] = _moves("unstarted", "canceled", "Todo", "Canceled")

    assert event.type is EventType.STATE_CHANGED


def test_map_issue_created_in_a_started_state_starts_at_creation() -> None:
    node = {
        **ISSUE_NODE,
        "stateHistory": _spans(
            (CREATED_AT, "In Progress", "started"),
            (MOVED_AT, "In Review", "started"),
            ("2026-07-04T09:00:00.000Z", "Done", "completed"),
        ),
    }

    item = map_issue(node)

    started = [e for e in item.events if e.type is EventType.STARTED]
    assert [e.external_id for e in started] == ["i1:started"]
    assert started[0].occurred_at == item.created_at


def test_map_issue_first_span_decides_the_initial_state() -> None:
    # The item was created in Backlog: no synthetic start, the move starts it.
    node = {
        **ISSUE_NODE,
        "stateHistory": _spans(
            (CREATED_AT, "Backlog", "backlog"),
            (MOVED_AT, "In Progress", "started"),
            ("2026-07-04T09:00:00.000Z", "Done", "completed"),
        ),
    }

    item = map_issue(node)

    assert [e.external_id for e in item.events if e.type is EventType.STARTED] == [
        f"i1:span:{MOVED_AT}"
    ]


def test_map_issue_created_in_started_without_spans_uses_current_state() -> None:
    item = map_issue({**ISSUE_NODE, "history": {"nodes": []}, "stateHistory": _spans()})

    assert [e.type for e in item.events] == [EventType.CREATED, EventType.STARTED]
    assert item.events[1].external_id == "i1:started"
    assert item.events[1].occurred_at == item.created_at


def test_map_issue_created_in_backlog_without_spans_gets_no_start() -> None:
    node = {
        **ISSUE_NODE,
        "state": {"name": "Backlog", "type": "backlog"},
        "history": {"nodes": []},
        "stateHistory": _spans(),
    }

    assert [e.type for e in map_issue(node).events] == [EventType.CREATED]


def test_map_issue_canceled_at_emits_canceled_keyed_by_time() -> None:
    first = map_issue({**ISSUE_NODE, "canceledAt": "2026-07-05T09:00:00.000Z"})
    again = map_issue({**ISSUE_NODE, "canceledAt": "2026-07-09T09:00:00.000Z"})

    [canceled] = [e for e in first.events if e.type is EventType.CANCELED]
    assert canceled.occurred_at == datetime(2026, 7, 5, 9, 0, tzinfo=UTC)
    assert canceled.external_id == "i1:canceled:2026-07-05T09:00:00.000Z"
    # Re-canceled after a reopen: a new canceledAt must yield a new event.
    assert [e.external_id for e in again.events if e.type is EventType.CANCELED] == [
        "i1:canceled:2026-07-09T09:00:00.000Z"
    ]


def test_map_issue_without_canceled_at_emits_no_canceled() -> None:
    for node in (ISSUE_NODE, {**ISSUE_NODE, "canceledAt": None}):
        assert not [e for e in map_issue(node).events if e.type is EventType.CANCELED]


def test_map_issue_created_in_a_completed_state_completes_at_creation() -> None:
    node = {
        **ISSUE_NODE,
        "state": {"name": "Done", "type": "completed"},
        "completedAt": "2026-07-01T10:00:00.120Z",
        "stateHistory": _spans((CREATED_AT, "Done", "completed")),
    }

    item = map_issue(node)

    assert [e.type for e in item.events] == [EventType.CREATED, EventType.COMPLETED]
    assert item.events[1].external_id == "i1:created-done"
    assert item.events[1].occurred_at == item.created_at


def test_map_issue_created_done_then_moved_within_done_still_completes_at_creation() -> None:
    node = {
        **ISSUE_NODE,
        "state": {"name": "Released", "type": "completed"},
        "stateHistory": _spans(
            (CREATED_AT, "Done", "completed"),
            ("2026-07-03T09:00:00.000Z", "Released", "completed"),
        ),
    }

    item = map_issue(node)

    completed = [e for e in item.events if e.type is EventType.COMPLETED]
    assert [e.external_id for e in completed] == ["i1:created-done"]


def test_map_issue_created_in_todo_and_completed_later_gets_no_created_done() -> None:
    node = {
        **ISSUE_NODE,
        "state": {"name": "Done", "type": "completed"},
        "stateHistory": _spans(
            (CREATED_AT, "Todo", "unstarted"),
            ("2026-07-01T10:00:30.000Z", "Done", "completed"),
        ),
    }

    completed = [e for e in map_issue(node).events if e.type is EventType.COMPLETED]

    assert [e.external_id for e in completed] == ["i1:span:2026-07-01T10:00:30.000Z"]


LABELS = {"lbl-blocked": "Blocked", "lbl-bug": "Bug"}


def test_label_changes_map_to_raw_label_events_with_names() -> None:
    events = map_history_entry(_label_entry(["lbl-blocked"], ["lbl-bug"]), LABELS)

    assert [(e.type, e.external_id, e.detail) for e in events] == [
        (EventType.LABEL_ADDED, "h9:label-added:lbl-blocked", "Blocked"),
        (EventType.LABEL_REMOVED, "h9:label-removed:lbl-bug", "Bug"),
    ]
    assert events[0].occurred_at == datetime(2026, 7, 2, 11, 0, tzinfo=UTC)


def test_a_deleted_label_is_skipped() -> None:
    assert map_history_entry(_label_entry(["lbl-gone"], []), LABELS) == []


def test_move_events_carry_state_types() -> None:
    [event] = _moves("backlog", "started", "Backlog", "In Progress")

    assert (event.from_state_type, event.to_state_type) == (StateType.BACKLOG, StateType.STARTED)


def _relation_entry(*changes: tuple[str, str]) -> dict[str, Any]:
    return {
        "id": "h7",
        "createdAt": "2026-10-02T14:51:38.794Z",
        "fromState": None,
        "toState": None,
        "relationChanges": [{"type": code, "identifier": ident} for code, ident in changes],
    }


def test_blocked_side_relation_codes_map_to_blocker_events() -> None:
    events = map_history_entry(
        _relation_entry(("ab", "OPS-1"), ("bo", "OPS-2"), ("rb", "OPS-3"), ("br", "OPS-4"))
    )

    assert [(e.type, e.detail, e.external_id) for e in events] == [
        (EventType.BLOCKER_ADDED, "OPS-1", "h7:blocker:ab:OPS-1"),
        (EventType.BLOCKER_ADDED, "OPS-2", "h7:blocker:bo:OPS-2"),
        (EventType.BLOCKER_CLEARED, "OPS-3", "h7:blocker:rb:OPS-3"),
        (EventType.BLOCKER_CLEARED, "OPS-4", "h7:blocker:br:OPS-4"),
    ]


def test_blocker_side_and_non_blocking_codes_are_ignored(caplog: pytest.LogCaptureFixture) -> None:
    codes = ["ax", "rx", "xr", "xo", "ar", "rr", "ad", "am", "rd", "rm"]

    with caplog.at_level(logging.WARNING):
        events = map_history_entry(_relation_entry(*((code, "X-1") for code in codes)))

    assert events == []
    assert caplog.records == []


def test_an_unknown_blocking_code_warns_once(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING):
        map_history_entry(_relation_entry(("bz", "X-1")))
        map_history_entry(_relation_entry(("bz", "X-2")))

    assert sum("bz" in r.getMessage() for r in caplog.records) == 1


def _blocker_events(node: dict[str, Any]) -> list[tuple[str | None, str]]:
    blocker_types = (EventType.BLOCKER_ADDED, EventType.BLOCKER_CLEARED)
    return [(e.detail, e.external_id) for e in map_issue(node).events if e.type in blocker_types]


def test_a_blocker_moved_between_teams_keeps_one_identifier() -> None:
    """A live case: ENG-664 moved to another team as OPS-1480,
    so Linear wrote the add as ENG-664 and the resolve as OPS-1480."""
    node = {
        **ISSUE_NODE,
        "inverseRelations": {
            "nodes": [
                {
                    "type": "blocks",
                    "issue": {"identifier": "OPS-1480", "previousIdentifiers": ["ENG-664"]},
                },
                {
                    "type": "related",
                    "issue": {"identifier": "OPS-9", "previousIdentifiers": ["ENG-1"]},
                },
            ]
        },
        "history": {
            "nodes": [
                {**_relation_entry(("ab", "ENG-664")), "id": "h1"},
                {**_relation_entry(("br", "OPS-1480")), "id": "h2"},
                {**_relation_entry(("ab", "ENG-1")), "id": "h3"},
            ]
        },
    }

    assert _blocker_events(node) == [
        ("OPS-1480", "h1:blocker:ab:ENG-664"),  # detail current, external_id raw
        ("OPS-1480", "h2:blocker:br:OPS-1480"),
        ("ENG-1", "h3:blocker:ab:ENG-1"),  # a "related" relation renames nothing
    ]


@pytest.mark.parametrize("inverse", [None, {"nodes": None}, {"nodes": [None]}])
def test_missing_or_null_inverse_relations_keep_raw_identifiers(inverse: object) -> None:
    node = {**ISSUE_NODE, "history": {"nodes": [_relation_entry(("ab", "ENG-664"))]}}
    if inverse is not None:
        node["inverseRelations"] = inverse

    assert _blocker_events(node) == [("ENG-664", "h7:blocker:ab:ENG-664")]


def test_labels_present_at_creation_are_added_at_creation() -> None:
    node = {
        **ISSUE_NODE,
        "labelIds": ["lbl-blocked", "lbl-bug"],
        "history": {
            "nodes": [
                *ISSUE_NODE["history"]["nodes"],
                # lbl-bug is first mentioned by a removal: it was there from the start
                {**_label_entry([], ["lbl-bug"]), "createdAt": "2026-07-03T00:00:00.000Z"},
            ]
        },
    }

    item = map_issue(node, {**LABELS, "lbl-new": "New"})
    born = [
        e
        for e in item.events
        if e.external_id.endswith(("label-born:lbl-blocked", "label-born:lbl-bug"))
    ]

    assert [(e.type, e.detail, e.occurred_at) for e in born] == [
        (EventType.LABEL_ADDED, "Blocked", datetime(2026, 7, 1, 10, 0, tzinfo=UTC)),
        (EventType.LABEL_ADDED, "Bug", datetime(2026, 7, 1, 10, 0, tzinfo=UTC)),
    ]


def test_map_issue_carries_state_type_labels_and_parent() -> None:
    node = {**ISSUE_NODE, "labelIds": ["lbl-bug", "lbl-gone"], "parent": {"id": "i0"}}

    item = map_issue(node, LABELS)

    assert (item.state_type, item.labels, item.parent_external_id) == (
        StateType.STARTED,
        ("Bug",),
        "i0",
    )


def test_node_without_new_optional_keys_maps_normally() -> None:
    # Review focus 1: a skipped node reads as vanished and sync deletes it.
    node = {
        **ISSUE_NODE,
        "labelIds": None,
        "parent": None,
        "history": {
            "nodes": [
                {**entry, "relationChanges": None} for entry in ISSUE_NODE["history"]["nodes"]
            ]
        },
    }

    item = map_issue(node)

    assert (item.labels, item.parent_external_id) == ((), None)
    assert [e.type for e in item.events] == [EventType.CREATED, EventType.STARTED]


def test_a_null_relation_change_is_skipped_not_fatal() -> None:
    entry = _relation_entry(("ab", "OPS-1"))
    entry["relationChanges"] = [None, {"type": "ab", "identifier": "OPS-1"}]

    events = map_history_entry(entry)

    assert [(e.type, e.detail) for e in events] == [(EventType.BLOCKER_ADDED, "OPS-1")]


def test_long_label_names_and_blockers_are_truncated_to_the_detail_column() -> None:
    long_name = "x" * 300
    entry = {
        **_relation_entry(("ab", long_name)),
        "addedLabelIds": ["l1"],
        "removedLabelIds": [],
    }
    node = {**ISSUE_NODE, "labelIds": ["l1"], "history": {"nodes": [entry]}}

    item = map_issue(node, {"l1": long_name})

    details = [e.detail for e in item.events if e.detail is not None]
    assert details
    assert all(len(d) == 255 for d in details)
    assert item.labels == ("x" * 255,)


def test_a_duplicate_state_is_typed_canceled() -> None:
    node = {**ISSUE_NODE, "state": {"name": "Duplicate", "type": "duplicate"}}

    assert map_issue(node).state_type is StateType.CANCELED


def test_move_into_duplicate_is_typed_canceled_and_stops() -> None:
    events = _moves("started", "duplicate", "In Progress", "Duplicate")

    assert [e.type for e in events] == [EventType.STATE_CHANGED, EventType.STOPPED]
    assert events[0].to_state_type is StateType.CANCELED


def test_an_unknown_state_type_maps_to_none() -> None:
    node = {**ISSUE_NODE, "state": {"name": "Parked", "type": "parked"}}

    assert map_issue(node).state_type is None


ARCHIVED_AT = "2026-09-22T23:24:09.271Z"


def _archive_cancels(node: dict[str, Any]) -> list[str]:
    return [e.external_id for e in map_issue(node).events if ":archived:" in e.external_id]


def test_map_issue_archived_while_open_is_canceled_at_archive_time() -> None:
    item = map_issue({**ISSUE_NODE, "archivedAt": ARCHIVED_AT})

    [canceled] = [e for e in item.events if e.type is EventType.CANCELED]
    assert canceled.external_id == f"i1:archived:{ARCHIVED_AT}"
    assert canceled.occurred_at == datetime(2026, 9, 22, 23, 24, 9, 271000, tzinfo=UTC)
    # The label still mirrors Linear; only the flow reads it as closed.
    assert (item.state, item.state_type) == ("In Progress", StateType.STARTED)


def test_map_issue_archived_after_closing_emits_no_archive_cancel() -> None:
    # Linear auto-archives closed issues: a Done one must stay delivered.
    for state in (
        {"name": "Done", "type": "completed"},
        {"name": "Canceled", "type": "canceled"},
        {"name": "Duplicate", "type": "duplicate"},
    ):
        assert _archive_cancels({**ISSUE_NODE, "state": state, "archivedAt": ARCHIVED_AT}) == []


def test_map_issue_not_archived_emits_no_archive_cancel() -> None:
    # ISSUE_NODE has no archivedAt key at all: it must still map, not be skipped.
    for node in (ISSUE_NODE, {**ISSUE_NODE, "archivedAt": None}):
        assert _archive_cancels(node) == []


def test_map_issue_carries_identifier_as_key() -> None:
    node = {**ISSUE_NODE, "identifier": "OPS-123"}

    assert map_issue(node, {}).key == "OPS-123"


def test_map_issue_without_identifier_has_no_key() -> None:
    node = {k: v for k, v in ISSUE_NODE.items() if k != "identifier"}

    assert map_issue(node, {}).key is None


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, WorkItemPriority.NONE),
        (1, WorkItemPriority.URGENT),
        (2, WorkItemPriority.HIGH),
        (3, WorkItemPriority.MEDIUM),
        (4, WorkItemPriority.LOW),
        (2.0, WorkItemPriority.HIGH),
        (None, None),
    ],
)
def test_map_issue_maps_linear_priority(value: object, expected: WorkItemPriority | None) -> None:
    assert map_issue({**ISSUE_NODE, "priority": value}).priority is expected


def test_map_issue_without_priority_reads_unknown_and_does_not_warn(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mapping, "_warned_priorities", set())

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        item = map_issue(ISSUE_NODE)

    assert item.priority is None
    assert not caplog.records


@pytest.mark.parametrize("value", [7, 2.5, True, "high", [1]])
def test_map_issue_keeps_an_issue_with_an_unknown_priority(
    value: object, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mapping, "_warned_priorities", set())

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        item = map_issue({**ISSUE_NODE, "priority": value})

    assert item.external_id == ISSUE_NODE["id"]
    assert item.priority is None
    assert len(caplog.records) == 1


def test_an_unknown_priority_warns_once_per_value(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mapping, "_warned_priorities", set())

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        map_issue({**ISSUE_NODE, "priority": 7})
        map_issue({**ISSUE_NODE, "id": "i2", "priority": 7})

    assert len(caplog.records) == 1


CYCLE = {
    "id": "c38",
    "name": None,
    "number": 38,
    "startsAt": "2026-11-04T03:00:00.000Z",
    "endsAt": "2026-11-18T03:00:00.000Z",
}


def test_map_issue_maps_the_cycle_to_an_iteration() -> None:
    item = map_issue({**ISSUE_NODE, "cycle": CYCLE})

    assert item.iteration == Iteration(
        "c38",
        "Cycle 38",
        datetime(2026, 11, 4, 3, tzinfo=UTC),
        datetime(2026, 11, 18, 3, tzinfo=UTC),
    )


def test_map_issue_keeps_a_named_cycle_name() -> None:
    item = map_issue({**ISSUE_NODE, "cycle": {**CYCLE, "name": "Hardening"}})

    assert item.iteration is not None
    assert item.iteration.name == "Hardening"


def test_map_issue_without_a_cycle_has_no_iteration() -> None:
    assert map_issue({**ISSUE_NODE, "cycle": None}).iteration is None
    assert map_issue(ISSUE_NODE).iteration is None  # field absent


def _parent_entry(
    entry_id: str, created_at: str, from_parent: str | None, to_parent: str | None
) -> dict[str, Any]:
    return {
        "id": entry_id,
        "createdAt": created_at,
        "fromState": None,
        "toState": None,
        "fromParentId": from_parent,
        "toParentId": to_parent,
    }


def _parent_events(node: dict[str, Any]) -> dict[str, str | None]:
    return {
        e.external_id: e.detail
        for e in map_issue(node).events
        if e.type is EventType.PARENT_CHANGED
    }


def test_history_entry_parent_change_is_an_event() -> None:
    events = map_history_entry(_parent_entry("h1", "2026-07-03T09:00:00.000Z", None, "p2"))

    (parent,) = [e for e in events if e.type is EventType.PARENT_CHANGED]
    assert parent.external_id == "h1:parent"
    assert parent.detail == "p2"
    assert parent.occurred_at == datetime(2026, 7, 3, 9, 0, tzinfo=UTC)


def test_parent_removed_is_an_event_without_detail() -> None:
    events = map_history_entry(_parent_entry("h1", "2026-07-03T09:00:00.000Z", "p1", None))

    assert [(e.type, e.detail) for e in events] == [(EventType.PARENT_CHANGED, None)]


def test_born_without_parent_when_the_first_change_adds_one() -> None:
    node = {
        **ISSUE_NODE,
        "parent": {"id": "p2"},
        "history": {
            "nodes": [  # newest first, as Linear may return them
                _parent_entry("h2", "2026-07-05T09:00:00.000Z", "p1", "p2"),
                _parent_entry("h1", "2026-07-03T09:00:00.000Z", None, "p1"),
            ]
        },
    }

    assert _parent_events(node) == {"h2:parent": "p2", "h1:parent": "p1"}


def test_born_parent_is_the_first_changes_from_parent() -> None:
    node = {
        **ISSUE_NODE,
        "parent": {"id": "p2"},
        "history": {"nodes": [_parent_entry("h1", "2026-07-03T09:00:00.000Z", "p1", "p2")]},
    }

    born = next(e for e in map_issue(node).events if e.external_id == "i1:parent-born")

    assert _parent_events(node) == {"i1:parent-born": "p1", "h1:parent": "p2"}
    assert born.occurred_at == datetime(2026, 7, 1, 10, 0, tzinfo=UTC)


def test_born_parent_without_history_is_the_current_parent() -> None:
    assert _parent_events({**ISSUE_NODE, "parent": {"id": "p9"}}) == {"i1:parent-born": "p9"}


def test_issue_never_parented_has_no_parent_events() -> None:
    assert _parent_events(ISSUE_NODE) == {}


def test_incomplete_history_emits_no_born_parent(caplog: pytest.LogCaptureFixture) -> None:
    node = {
        **ISSUE_NODE,
        "parent": {"id": "p2"},
        "history": {
            "nodes": [_parent_entry("h1", "2026-07-03T09:00:00.000Z", "p1", "p2")],
            "pageInfo": {"hasNextPage": True, "endCursor": "c"},
        },
    }

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        events = _parent_events(node)

    assert events == {"h1:parent": "p2"}
    assert any("history" in r.getMessage() for r in caplog.records)


def test_complete_long_history_does_not_warn(caplog: pytest.LogCaptureFixture) -> None:
    entries = [
        {**_entry("backlog", "started"), "id": f"h{i}"} for i in range(HISTORY_PAGE_SIZE + 1)
    ]
    done = {"hasNextPage": False, "endCursor": None}
    node = {**ISSUE_NODE, "history": {"nodes": entries, "pageInfo": done}}

    with caplog.at_level(logging.WARNING, logger="app.infrastructure.connectors.linear.mapping"):
        map_issue(node)

    assert not caplog.records


def _at(minute: int) -> str:
    return f"2026-07-02T09:{minute:02d}:00.000Z"


def test_map_issue_takes_moves_from_state_spans() -> None:
    # Done, back to work for a moment, then Done again: the moves a rewritten
    # history entry loses are all in the spans.
    node = {
        **ISSUE_NODE,
        "state": {"name": "Done", "type": "completed"},
        "stateHistory": _spans(
            (CREATED_AT, "Todo", "unstarted"),
            (_at(1), "In Progress", "started"),
            (_at(2), "Done", "completed"),
            (_at(3), "In Progress", "started"),
            (_at(4), "Waiting for Deploy", "started"),
            (_at(5), "Done", "completed"),
        ),
    }

    item = map_issue(node)

    moves = [e for e in item.events if e.to_state is not None]
    assert [(e.type, e.from_state, e.to_state, e.occurred_at) for e in moves] == [
        (EventType.STARTED, "Todo", "In Progress", datetime(2026, 7, 2, 9, 1, tzinfo=UTC)),
        (EventType.COMPLETED, "In Progress", "Done", datetime(2026, 7, 2, 9, 2, tzinfo=UTC)),
        (EventType.STARTED, "Done", "In Progress", datetime(2026, 7, 2, 9, 3, tzinfo=UTC)),
        (
            EventType.STATE_CHANGED,
            "In Progress",
            "Waiting for Deploy",
            datetime(2026, 7, 2, 9, 4, tzinfo=UTC),
        ),
        (EventType.COMPLETED, "Waiting for Deploy", "Done", datetime(2026, 7, 2, 9, 5, tzinfo=UTC)),
    ]
    assert moves[0].external_id == f"i1:span:{_at(1)}"
    assert item.replaces_moves is True


def test_history_entry_with_a_state_change_emits_no_move() -> None:
    entry = {**_entry("backlog", "started"), "addedLabelIds": ["l1"], "removedLabelIds": []}

    events = map_history_entry(entry, {"l1": "Bug"})

    assert [e.type for e in events] == [EventType.LABEL_ADDED]
    assert all(e.to_state is None for e in events)


def test_single_span_issue_emits_no_moves_and_keeps_born_started() -> None:
    node = {
        **ISSUE_NODE,
        "state": {"name": "In Review", "type": "started"},
        "stateHistory": _spans((CREATED_AT, "In Review", "started")),
    }

    item = map_issue(node)

    assert not [e for e in item.events if e.to_state is not None]
    assert [e.external_id for e in item.events if e.type is EventType.STARTED] == ["i1:started"]


def test_span_with_deleted_state_is_skipped() -> None:
    node = {
        **ISSUE_NODE,
        "stateHistory": _spans(
            (CREATED_AT, "Todo", "unstarted"),
            (_at(1), "Gone", None),
            (_at(2), "In Progress", "started"),
        ),
    }

    moves = [e for e in map_issue(node).events if e.to_state is not None]

    assert [(e.from_state, e.to_state, e.occurred_at) for e in moves] == [
        ("Todo", "In Progress", datetime(2026, 7, 2, 9, 2, tzinfo=UTC))
    ]


def test_empty_state_history_does_not_replace_moves_or_invent_a_creation_state() -> None:
    # Spans missing for an issue with moves: keep the stored moves, and take the
    # creation state from the history as before — not "born done" from the current state.
    node = {
        **ISSUE_NODE,
        "state": {"name": "Done", "type": "completed"},
        "stateHistory": _spans(),
    }

    item = map_issue(node)

    assert item.replaces_moves is False
    assert "i1:created-done" not in {e.external_id for e in item.events}


def test_issue_without_spans_keeps_its_history_moves() -> None:
    # No span data: the moves come from the history entries, as before ADR-0035.
    node = {**ISSUE_NODE, "stateHistory": _spans()}

    moves = [e for e in map_issue(node).events if e.to_state is not None]

    assert [(e.external_id, e.type, e.to_state) for e in moves] == [
        ("h1", EventType.STARTED, "In Progress")
    ]


def test_deleted_first_span_starts_the_item_at_the_next_known_state() -> None:
    node = {
        **ISSUE_NODE,
        "stateHistory": _spans(
            (CREATED_AT, "Gone", None),
            (_at(1), "In Progress", "started"),
            (_at(2), "Done", "completed"),
        ),
    }

    events = map_issue(node).events

    moves = [(e.type, e.from_state, e.to_state) for e in events if e.to_state is not None]
    assert moves == [
        (EventType.STARTED, None, "In Progress"),
        (EventType.COMPLETED, "In Progress", "Done"),
    ]
    assert "i1:started" not in {e.external_id for e in events}


def test_map_issue_with_incomplete_state_history_does_not_replace_moves() -> None:
    node = {**ISSUE_NODE, "stateHistory": _spans((CREATED_AT, "Todo", "unstarted"), more=True)}

    assert map_issue(node).replaces_moves is False


def test_map_issue_without_state_history_does_not_replace_moves() -> None:
    node = {key: value for key, value in ISSUE_NODE.items() if key != "stateHistory"}

    item = map_issue(node)

    assert item.replaces_moves is False
    assert [e.type for e in item.events] == [EventType.CREATED, EventType.STARTED]
