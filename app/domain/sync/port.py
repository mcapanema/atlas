from datetime import datetime
from typing import Protocol

from app.domain.codebases.entities import CodebaseSource
from app.domain.sync.source import (
    SourceCodebase,
    SourceDeployment,
    SourceIncident,
    SourceProject,
    SourcePullRequest,
    SourceTeam,
    SourceWorkItem,
)
from app.domain.teams.entities import TrackerSource


class DataSourceError(Exception):
    """An external delivery system failed (HTTP error, bad payload, timeout).

    Raised by DeliveryDataSource implementations; Presentation maps it to 502.
    Deliberately not a ValueError — the global ValueError handler returns 422
    blaming the client, which is wrong for an upstream failure.
    `status` is the vendor's HTTP status when one answered (None for a network failure).
    """

    def __init__(self, message: str, *, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class DeliveryDataSource(Protocol):
    """Port for an external delivery system. Implemented by connectors in Infrastructure."""

    @property
    def source(self) -> TrackerSource:
        """The tracker stamped on the teams this port returns."""
        ...

    async def fetch_teams(self) -> list[SourceTeam]: ...

    async def fetch_projects(self) -> list[SourceProject]: ...

    async def fetch_work_items(self, team_external_id: str | None = None) -> list[SourceWorkItem]:
        """Every work item, or only one team's when team_external_id is given."""
        ...

    async def fetch_organization_name(self) -> str:
        """Name of the workspace the credentials are scoped to."""
        ...


class CodeHostSource(Protocol):
    """Port for an external code host (repositories, pull requests, deployments)."""

    @property
    def source(self) -> CodebaseSource:
        """The source stamped on the codebases this port returns."""
        ...

    async def fetch_codebases(self) -> list[SourceCodebase]: ...

    async def fetch_pull_requests(
        self, codebase_external_id: str, since: datetime
    ) -> list[SourcePullRequest]:
        """Every pull request updated at or after `since`."""
        ...

    async def fetch_deployments(
        self, codebase_external_id: str, since: datetime
    ) -> list[SourceDeployment]:
        """Every deployment created at or after `since`, in any environment."""
        ...


class IncidentSource(Protocol):
    """Port for an external incident tracker."""

    async def fetch_incidents(self, since: datetime) -> list[SourceIncident]:
        """Every incident modified at or after `since`; test incidents are left out."""
        ...


class DatadogSource(CodeHostSource, IncidentSource, Protocol):
    """A source that is both a code host (services, deployments) and an incident source."""
