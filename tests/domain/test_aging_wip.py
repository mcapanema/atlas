from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from app.domain.metric_rules.entities import DEFAULT_RULES, MetricRules
from app.domain.metrics.aging import compute_aging_wip
from app.domain.metrics.samples import FlowSample
from app.domain.work_items.entities import StateType, WorkItem, WorkItemType

NOW = datetime(2026, 7, 10, tzinfo=UTC)


def _pair(
    title: str, *, started_days: int | None, completed_days: int | None
) -> tuple[WorkItem, FlowSample]:
    item = WorkItem(team_id=uuid4(), title=title, state="in_progress")
    sample = FlowSample(
        created_at=NOW - timedelta(days=30),
        started_at=NOW - timedelta(days=started_days) if started_days is not None else None,
        completed_at=(NOW - timedelta(days=completed_days) if completed_days is not None else None),
        blocked_time=timedelta(0),
    )
    return item, sample


def test_lists_in_progress_items_oldest_first_with_p85_flag() -> None:
    old = _pair("Old", started_days=10, completed_days=None)
    young = _pair("Young", started_days=2, completed_days=None)
    done = _pair("Done", started_days=8, completed_days=1)  # cycle = 7d -> p85 = 7d

    aging = compute_aging_wip([young, done, old], now=NOW)

    assert aging.cycle_time_percentile == timedelta(days=7)
    assert [a.title for a in aging.items] == ["Old", "Young"]
    assert aging.items[0].age == timedelta(days=10)
    assert aging.items[0].over_percentile is True
    assert aging.items[1].over_percentile is False
    assert aging.items[0].work_item_id == old[0].id


def test_no_completed_history_means_no_p85_and_no_flags() -> None:
    doing = _pair("Doing", started_days=5, completed_days=None)

    aging = compute_aging_wip([doing], now=NOW)

    assert aging.cycle_time_percentile is None
    assert aging.items[0].over_percentile is False
    assert aging.cycle_time_median is None
    assert aging.items[0].over_median is False


def test_flags_items_past_the_median_cycle_time() -> None:
    # Cycles 2d, 4d, 10d -> P50 = 4d, P85 = 8.2d (inclusive interpolation).
    done = [_pair(f"Done {d}", started_days=d + 1, completed_days=1) for d in (2, 4, 10)]
    past_both = _pair("Past both", started_days=9, completed_days=None)
    past_median = _pair("Past median", started_days=5, completed_days=None)
    young = _pair("Young", started_days=3, completed_days=None)

    aging = compute_aging_wip([*done, past_both, past_median, young], now=NOW)

    assert aging.cycle_time_median == timedelta(days=4)
    flags = {a.title: (a.over_percentile, a.over_median) for a in aging.items}
    assert flags == {
        "Past both": (True, True),
        "Past median": (False, True),
        "Young": (False, False),
    }


def test_unstarted_and_completed_items_are_excluded() -> None:
    backlog = _pair("Backlog", started_days=None, completed_days=None)
    done = _pair("Done", started_days=8, completed_days=1)

    aging = compute_aging_wip([backlog, done], now=NOW)

    assert aging.items == ()


def test_moved_back_and_canceled_items_are_excluded() -> None:
    item, sample = _pair("Moved back", started_days=10, completed_days=None)
    moved_back = (item, replace(sample, stopped_at=NOW - timedelta(days=4)))
    item2, sample2 = _pair("Canceled", started_days=9, completed_days=None)
    canceled = (item2, replace(sample2, stopped_at=NOW - timedelta(days=1), canceled=True))
    doing = _pair("Doing", started_days=3, completed_days=None)

    aging = compute_aging_wip([moved_back, canceled, doing], now=NOW)

    assert [a.title for a in aging.items] == ["Doing"]


def test_items_carry_the_current_assignee() -> None:
    item, sample = _pair("Owned", started_days=3, completed_days=None)
    unowned = _pair("Unowned", started_days=1, completed_days=None)

    aging = compute_aging_wip([(replace(item, assignee="Ada Lovelace"), sample), unowned], now=NOW)

    assert [(a.title, a.assignee) for a in aging.items] == [
        ("Owned", "Ada Lovelace"),
        ("Unowned", None),
    ]


def test_items_blocked_now_are_flagged() -> None:
    item, sample = _pair("Waiting", started_days=5, completed_days=None)
    free = _pair("Free", started_days=3, completed_days=None)

    aging = compute_aging_wip([(item, replace(sample, blocked_now=True)), free], now=NOW)

    assert [(a.title, a.blocked) for a in aging.items] == [("Waiting", True), ("Free", False)]


def test_items_blocked_in_the_past_are_not_flagged() -> None:
    item, sample = _pair("Was stuck", started_days=5, completed_days=None)
    lifted = replace(sample, blocked_time=timedelta(days=2), blocked_now=False)

    aging = compute_aging_wip([(item, lifted)], now=NOW)

    assert aging.items[0].blocked is False


def test_stream_rules_set_each_items_effective_type() -> None:
    bug = _pair("Bug", started_days=3, completed_days=None)
    bug = (replace(bug[0], labels=("Bug",)), bug[1])
    task = _pair("Task", started_days=2, completed_days=None)
    no_mapping = MetricRules(type_labels=())

    aging = compute_aging_wip([bug, task], now=NOW, stream_rules=[DEFAULT_RULES, no_mapping])

    assert [(a.title, a.type) for a in aging.items] == [
        ("Bug", WorkItemType.BUG),
        ("Task", WorkItemType.TASK),
    ]


def test_without_stream_rules_the_type_is_the_stored_type() -> None:
    labelled, stored = (_pair(t, started_days=3, completed_days=None) for t in ("A", "B"))
    labelled = (replace(labelled[0], labels=("Bug",)), labelled[1])
    stored = (replace(stored[0], type=WorkItemType.SPIKE), stored[1])

    aging = compute_aging_wip([labelled, stored], now=NOW)

    assert {a.title: a.type for a in aging.items} == {
        "A": WorkItemType.TASK,
        "B": WorkItemType.SPIKE,
    }


def test_mismatched_stream_rules_raise() -> None:
    doing = _pair("Doing", started_days=3, completed_days=None)

    with pytest.raises(ValueError, match="stream_rules"):
        compute_aging_wip([doing, doing], now=NOW, stream_rules=[DEFAULT_RULES])


def test_the_tracker_state_now_wins_over_a_lagging_event_stream() -> None:
    # The events still say "in progress", but the tracker already shows the item
    # done, canceled or back in the backlog: aging is about now, so it is not WIP.
    doing = _pair("Doing", started_days=3, completed_days=None)
    shown_done = _pair("Shown done", started_days=4, completed_days=None)
    shown_backlog = _pair("Shown backlog", started_days=5, completed_days=None)
    shown_canceled = _pair("Shown canceled", started_days=6, completed_days=None)
    unknown = _pair("Unknown type", started_days=2, completed_days=None)
    pairs = [
        (replace(doing[0], state_type=StateType.STARTED), doing[1]),
        (replace(shown_done[0], state="Done", state_type=StateType.COMPLETED), shown_done[1]),
        (
            replace(shown_backlog[0], state="Backlog", state_type=StateType.BACKLOG),
            shown_backlog[1],
        ),
        (
            replace(shown_canceled[0], state="Canceled", state_type=StateType.CANCELED),
            shown_canceled[1],
        ),
        unknown,  # no state type (REST-created): the events decide
    ]

    aging = compute_aging_wip(pairs, now=NOW)

    assert [a.title for a in aging.items] == ["Doing", "Unknown type"]
