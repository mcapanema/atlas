"""WIP: work items in progress at a point in time.

In progress means started and not yet completed, moved back, or canceled.
"""

from collections.abc import Sequence
from datetime import datetime

from app.domain.metrics.samples import FlowSample, in_progress


def wip(
    samples: Sequence[FlowSample], *, at: datetime, tracker_open: Sequence[bool] | None = None
) -> int:
    """Count samples in progress at `at` (see `in_progress`).

    `tracker_open[i]` (samples.tracker_open of sample i's item) False drops
    an item the tracker no longer shows started; omitted, events decide.

    ponytail: a reopened item's completed_at/stopped_at is voided, so it
    counts as WIP "now" (true) but also for past instants where it was
    actually done or parked — fine for the current-WIP stat this feeds; the
    CFD replays full event history for past days.
    """
    return sum(
        1
        for i, sample in enumerate(samples)
        if in_progress(sample, at) and (tracker_open is None or tracker_open[i])
    )
