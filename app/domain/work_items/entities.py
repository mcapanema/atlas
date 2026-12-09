from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from app.domain._time import require_aware, utcnow

DEFAULT_STATE = "backlog"


class WorkItemType(StrEnum):
    """Normalized delivery unit type. External issue types map onto these."""

    STORY = "story"
    TASK = "task"
    BUG = "bug"
    SPIKE = "spike"
    OTHER = "other"


class WorkItemPriority(StrEnum):
    """Normalized priority; Linear's 0-4 and Jira's named levels map onto these in the connector."""

    URGENT = "urgent"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    NONE = "none"


class StateType(StrEnum):
    """A workflow state's category — the vocabulary Linear (and most trackers) share."""

    TRIAGE = "triage"
    BACKLOG = "backlog"
    UNSTARTED = "unstarted"
    STARTED = "started"
    COMPLETED = "completed"
    CANCELED = "canceled"


# Every category in workflow order: how a team's states are listed.
STATE_TYPE_ORDER = (
    StateType.TRIAGE,
    StateType.BACKLOG,
    StateType.UNSTARTED,
    StateType.STARTED,
    StateType.COMPLETED,
    StateType.CANCELED,
)
# The open categories in workflow order: the forecast-remaining choices.
OPEN_STATE_TYPES = (StateType.TRIAGE, StateType.BACKLOG, StateType.UNSTARTED, StateType.STARTED)
# Not started yet: where a Done or Canceled item lands when it is reopened.
NOT_STARTED_STATE_TYPES = frozenset({StateType.TRIAGE, StateType.BACKLOG, StateType.UNSTARTED})


@dataclass(frozen=True)
class Iteration:
    """A planned timebox in the source system: a Linear cycle, a Jira sprint."""

    external_id: str
    name: str
    starts_at: datetime
    ends_at: datetime

    def __post_init__(self) -> None:
        require_aware("Iteration", starts_at=self.starts_at, ends_at=self.ends_at)
        if self.ends_at <= self.starts_at:
            raise ValueError("Iteration must end after it starts")


@dataclass
class WorkItem:
    """The atomic unit of delivery. Owned by a Team, optionally within a Project."""

    team_id: UUID
    title: str
    type: WorkItemType = WorkItemType.TASK
    state: str = DEFAULT_STATE
    project_id: UUID | None = None
    external_id: str | None = None
    # Deep link to the item in the origin system; None for manually created items.
    url: str | None = None
    # The current state's category; None when unknown (created via the REST API).
    state_type: StateType | None = None
    # Current label names, as the source system spells them.
    labels: tuple[str, ...] = ()
    # The parent issue, when it is in Atlas too; None otherwise.
    parent_id: UUID | None = None
    # The assignee's shown name, resolved on load; write `assignee_id`.
    assignee: str | None = None
    # The assigned Person, once resolved; None when unassigned.
    assignee_id: UUID | None = None
    # The item's human-readable key in its source, e.g. OPS-123.
    key: str | None = None
    # None means unknown (not synced yet, an unknown source value, or created
    # through the REST API); NONE means the source says "no priority".
    priority: WorkItemPriority | None = None
    # The item's current timebox in its source (a Linear cycle, a Jira sprint);
    # None when unplanned or unknown.
    iteration: Iteration | None = None
    id: UUID = field(default_factory=uuid4)
    created_at: datetime = field(default_factory=utcnow)

    def __post_init__(self) -> None:
        stripped = self.title.strip()
        if not stripped:
            raise ValueError("WorkItem title must not be empty")
        self.title = stripped
