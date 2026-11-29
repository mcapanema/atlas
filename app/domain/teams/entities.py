from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from app.domain._time import utcnow


class TrackerSource(StrEnum):
    """The issue tracker a synced team's work comes from."""

    LINEAR = "linear"
    JIRA = "jira"

    @property
    def label(self) -> str:
        return "Linear" if self is TrackerSource.LINEAR else "Jira"


@dataclass
class Team:
    """A group responsible for delivering software. Teams own Projects and Work Items."""

    organization_id: UUID
    name: str
    external_id: str | None = None
    # The tracker the team was synced from; None when created by hand.
    source: TrackerSource | None = None
    # When a sync last pulled this team's work items from the source; None
    # if never. Dates the team's data even when the sync brought no events.
    last_synced_at: datetime | None = None
    id: UUID = field(default_factory=uuid4)
    created_at: datetime = field(default_factory=utcnow)

    def __post_init__(self) -> None:
        stripped = self.name.strip()
        if not stripped:
            raise ValueError("Team name must not be empty")
        self.name = stripped
