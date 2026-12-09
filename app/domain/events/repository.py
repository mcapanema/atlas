from collections.abc import Collection, Mapping
from typing import Protocol
from uuid import UUID

from app.domain.events.entities import Event, EventType
from app.domain.work_items.entities import StateType


class EventRepository(Protocol):
    """Port for persisting and retrieving Events. Implemented in Infrastructure."""

    async def add(self, event: Event) -> None: ...

    async def delete_for_work_items(self, work_item_ids: list[UUID]) -> None: ...

    async def delete_sourced_for_work_items(self, work_item_ids: list[UUID]) -> None:
        """Delete these items' source-derived events (external_id set) for a rebuild.

        Events recorded through the events API carry no external_id and stay.
        """
        ...

    async def stored_move_ids(self, work_item_ids: list[UUID]) -> dict[UUID, set[str]]:
        """Per item, the external ids of its source-derived moves: events with an
        external_id that enter a state (to_state set) or are a derived STOPPED.
        Items without any are absent.
        """
        ...

    async def delete_by_external_ids(self, external_ids: list[str]) -> int:
        """Delete the events with these external ids; the number deleted.

        An exception to insert-only events (ADR-0035): stale source moves.
        """
        ...

    async def list_for_work_item(self, work_item_id: UUID) -> list[Event]: ...

    async def list_for_work_items(
        self, work_item_ids: list[UUID], types: Collection[EventType] | None = None
    ) -> list[Event]:
        """The items' events by occurred_at; only `types` when given."""
        ...

    async def parent_events_naming(self, parent_external_ids: list[str]) -> list[Event]:
        """PARENT_CHANGED events whose new parent is one of `parent_external_ids`."""
        ...

    async def get_by_external_id(self, external_id: str) -> Event | None: ...

    async def existing_external_ids(self, external_ids: list[str]) -> set[str]: ...

    async def completed_external_ids(self, external_ids: list[str]) -> set[str]:
        """Stored events among `external_ids` whose type is COMPLETED."""
        ...

    async def external_ids_missing_state_types(self, external_ids: list[str]) -> set[str]:
        """Stored events among `external_ids` whose state types are still unknown."""
        ...

    async def fill_state_types(
        self, types_by_external_id: Mapping[str, tuple[StateType | None, StateType | None]]
    ) -> int:
        """Set (from, to) state types on stored events whose types are unknown; never overwrite.

        An exception to insert-only events (ADR-0011). Returns rows changed.
        """
        ...

    async def rename_blockers(self, details_by_external_id: Mapping[str, str]) -> int:
        """Set the blocker identifier on stored BLOCKER_ADDED/CLEARED events whose detail differs.

        An exception to insert-only events: a blocker moved to another team
        changes identifier after its events were stored. Returns rows changed.
        """
        ...
