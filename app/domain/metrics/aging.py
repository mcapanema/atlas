"""Aging WIP: how long current in-progress items have been in flight.

Flags items whose in-progress age exceeds the scope's recent completed
cycle-time percentile (the team's aging_percentile over its aging_history_days,
P85 over 90 days by default) — the "this one is quietly getting stuck" signal
from Kanban practice. A second, earlier line at the median (P50) of the same
history marks items running longer than usual (`over_median`). Items whose
block is still open are marked `blocked`.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from app.domain.metric_rules.entities import DEFAULT_RULES, MetricRules
from app.domain.metrics.cycle_time import cycle_times
from app.domain.metrics.samples import FlowSample, in_progress
from app.domain.metrics.stats import percentile
from app.domain.work_items.entities import StateType, WorkItem, WorkItemType


@dataclass(frozen=True)
class AgingItem:
    """One in-progress work item and how long it has been in progress."""

    work_item_id: UUID
    title: str
    state: str
    age: timedelta
    over_percentile: bool
    # Who the item is assigned to as of the last sync; None when unassigned.
    assignee: str | None = None
    # A blocked period is still open at the end of the item's history, under
    # the scope's metric rules (FlowSample.blocked_now).
    blocked: bool = False
    # Past the median (P50) cycle time of the same aging history.
    over_median: bool = False
    # The effective type under the item's team's rules (MetricRules.type_of).
    type: WorkItemType = WorkItemType.TASK


@dataclass(frozen=True)
class AgingWip:
    """In-progress items at `now`, oldest first, with the cycle-time reference line.

    `cycle_time_percentile` is the `percentile` (the team's aging_percentile)
    of cycle times completed in the trailing `history_days` (its
    aging_history_days); None when nothing completed in them.
    `cycle_time_median` is the P50 of the same cycle times (None likewise).
    """

    now: datetime
    cycle_time_percentile: timedelta | None
    items: tuple[AgingItem, ...]
    percentile: int = DEFAULT_RULES.aging_percentile
    history_days: int = DEFAULT_RULES.aging_history_days
    cycle_time_median: timedelta | None = None


def completed_cycles(
    samples: Sequence[FlowSample], *, end: datetime, history_days: int
) -> list[timedelta]:
    """Cycle times of the samples completed in (end - history_days, end]."""
    since = end - timedelta(days=history_days)
    return cycle_times(
        [s for s in samples if s.completed_at is not None and since < s.completed_at <= end]
    )


def aging_reference(
    samples: Sequence[FlowSample], *, now: datetime, pct: int, history_days: int
) -> timedelta | None:
    """The `pct` percentile of cycle times completed in (now - history_days, now]."""
    recent = completed_cycles(samples, end=now, history_days=history_days)
    if not recent:
        return None
    return timedelta(seconds=percentile([c.total_seconds() for c in recent], pct))


def compute_aging_wip(
    items_with_samples: list[tuple[WorkItem, FlowSample]],
    *,
    now: datetime,
    aging_percentile: int = DEFAULT_RULES.aging_percentile,
    history_days: int = DEFAULT_RULES.aging_history_days,
    stream_rules: Sequence[MetricRules] | None = None,
) -> AgingWip:
    """Age of every item in progress at `now` (started, not completed).

    The reference lines are `aging_reference` at the team percentile and at
    P50; over_percentile and over_median are False everywhere when nothing
    completed in the aging history. `stream_rules[i]` (the rules of
    `items_with_samples[i]`) set each item's effective type; omitted, an
    item keeps its stored type.
    """
    if stream_rules and len(stream_rules) != len(items_with_samples):
        raise ValueError(
            f"stream_rules has {len(stream_rules)} entries for {len(items_with_samples)} items"
        )
    samples = [sample for _, sample in items_with_samples]
    limit = aging_reference(samples, now=now, pct=aging_percentile, history_days=history_days)
    median = aging_reference(samples, now=now, pct=50, history_days=history_days)
    aging: list[AgingItem] = []
    for index, (item, sample) in enumerate(items_with_samples):
        if not in_progress(sample, now) or sample.started_at is None:
            continue
        # The tracker's current state beats a lagging event stream: an item it
        # already shows as done, canceled or not started is not in progress now.
        if item.state_type is not None and item.state_type is not StateType.STARTED:
            continue
        age = sample.elapsed(sample.started_at, now)
        aging.append(
            AgingItem(
                work_item_id=item.id,
                title=item.title,
                state=item.state,
                age=age,
                over_percentile=limit is not None and age > limit,
                assignee=item.assignee,
                blocked=sample.blocked_now,
                over_median=median is not None and age > median,
                type=stream_rules[index].type_of(item) if stream_rules else item.type,
            )
        )
    aging.sort(key=lambda a: a.age, reverse=True)
    return AgingWip(
        now=now,
        cycle_time_percentile=limit,
        items=tuple(aging),
        percentile=aging_percentile,
        history_days=history_days,
        cycle_time_median=median,
    )
