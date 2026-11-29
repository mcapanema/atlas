import secrets
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.advisor.runs import AdviceRunService
from app.application.advisor.service import AdvisorService
from app.application.auth.mcp_tokens import McpTokenService
from app.application.auth.service import AuthService
from app.application.auth.users import UserService
from app.application.codebases.service import CodebaseService
from app.application.codebases.sync import CodeSyncService
from app.application.credentials.service import CredentialService
from app.application.events.service import EventService
from app.application.forecasting.service import ForecastService
from app.application.incidents.sync import IncidentSyncService
from app.application.metric_rules.resolver import MetricRulesResolver
from app.application.metric_rules.service import MetricRulesService
from app.application.metrics.dora import DoraService
from app.application.metrics.service import MetricsService
from app.application.organizations.service import OrganizationService
from app.application.people.service import PeopleService
from app.application.personas.service import PersonaService
from app.application.projects.service import ProjectService
from app.application.snapshots.service import SnapshotService
from app.application.sync.service import SyncService
from app.application.sync_schedules.service import SyncScheduleService
from app.application.teams.service import TeamService
from app.application.work_items.service import WorkItemService
from app.config import get_settings
from app.domain.advisor.port import AdvisorPort
from app.domain.auth.entities import User
from app.domain.credentials.entities import Integration
from app.domain.credentials.port import CredentialVerifier
from app.domain.credentials.repository import CredentialRepository
from app.domain.sync.port import CodeHostSource, DatadogSource, DeliveryDataSource, IncidentSource
from app.domain.teams.entities import TrackerSource
from app.infrastructure.ai.advisor import OpenRouterAdvisor
from app.infrastructure.connectors.datadog.client import DatadogClient
from app.infrastructure.connectors.datadog.datasource import DatadogDataSource
from app.infrastructure.connectors.github.client import GitHubGraphQLClient
from app.infrastructure.connectors.github.datasource import GitHubDataSource
from app.infrastructure.connectors.jira.client import JiraClient
from app.infrastructure.connectors.jira.datasource import JiraDataSource
from app.infrastructure.connectors.linear.client import LinearGraphQLClient
from app.infrastructure.connectors.linear.datasource import LinearDataSource
from app.infrastructure.credential_checks import ProviderCredentialVerifier
from app.infrastructure.repositories.advice_runs import SqlAlchemyAdviceRunRepository
from app.infrastructure.repositories.auth import (
    SqlAlchemyAuthSessionRepository,
    SqlAlchemyMcpTokenRepository,
    SqlAlchemyUserRepository,
)
from app.infrastructure.repositories.codebases import (
    SqlAlchemyCodebaseRepository,
    SqlAlchemyDeploymentRepository,
    SqlAlchemyPullRequestRepository,
)
from app.infrastructure.repositories.credentials import SqlAlchemyCredentialRepository
from app.infrastructure.repositories.events import SqlAlchemyEventRepository
from app.infrastructure.repositories.incidents import SqlAlchemyServiceIncidentRepository
from app.infrastructure.repositories.metric_rules import SqlAlchemyMetricRuleOverridesRepository
from app.infrastructure.repositories.organizations import SqlAlchemyOrganizationRepository
from app.infrastructure.repositories.people import SqlAlchemyPersonRepository
from app.infrastructure.repositories.personas import (
    SqlAlchemyAdviceFeedbackRepository,
    SqlAlchemyPersonaGuidanceRepository,
)
from app.infrastructure.repositories.projects import SqlAlchemyProjectRepository
from app.infrastructure.repositories.snapshots import (
    SqlAlchemyForecastSnapshotRepository,
    SqlAlchemyMetricSnapshotRepository,
)
from app.infrastructure.repositories.sync_schedules import SqlAlchemySyncScheduleRepository
from app.infrastructure.repositories.teams import SqlAlchemyTeamRepository
from app.infrastructure.repositories.work_items import SqlAlchemyWorkItemRepository
from app.infrastructure.secrets import cipher_for


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    # ponytail: request-scoped commit-on-success. Introduce an explicit Unit of Work
    # only when a single request must coordinate writes across multiple repositories.
    sessionmaker = request.app.state.sessionmaker
    async with sessionmaker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


# scope="function": the teardown above (the commit) runs when the route
# returns, BEFORE the response is sent — so a 2xx means the write is
# durable and a failed commit is a 5xx (or 409 via the IntegrityError
# handler). FastAPI's default "request" scope commits after the response
# went out: a failed commit was a silent rollback behind a success
# (review 2026-10-04, F1).
SessionDep = Annotated[AsyncSession, Depends(get_session, scope="function")]


def rules_resolver_for(session: AsyncSession) -> MetricRulesResolver:
    return MetricRulesResolver(
        SqlAlchemyMetricRuleOverridesRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyProjectRepository(session),
    )


def credential_repository_for(session: AsyncSession) -> CredentialRepository:
    return SqlAlchemyCredentialRepository(session, cipher_for(get_settings().secret_key_file))


def get_credential_verifier() -> CredentialVerifier:
    return ProviderCredentialVerifier()


def get_credential_service(
    session: SessionDep, verifier: Annotated[CredentialVerifier, Depends(get_credential_verifier)]
) -> CredentialService:
    return CredentialService(credential_repository_for(session), verifier)


CredentialServiceDep = Annotated[CredentialService, Depends(get_credential_service)]


def get_organization_service(session: SessionDep) -> OrganizationService:
    return OrganizationService(SqlAlchemyOrganizationRepository(session))


OrganizationServiceDep = Annotated[OrganizationService, Depends(get_organization_service)]


def get_team_service(session: SessionDep) -> TeamService:
    return TeamService(SqlAlchemyTeamRepository(session))


TeamServiceDep = Annotated[TeamService, Depends(get_team_service)]


def get_people_service(session: SessionDep) -> PeopleService:
    return PeopleService(SqlAlchemyPersonRepository(session))


PeopleServiceDep = Annotated[PeopleService, Depends(get_people_service)]


def get_project_service(session: SessionDep) -> ProjectService:
    return ProjectService(
        SqlAlchemyProjectRepository(session), SqlAlchemyWorkItemRepository(session)
    )


ProjectServiceDep = Annotated[ProjectService, Depends(get_project_service)]


def get_work_item_service(session: SessionDep) -> WorkItemService:
    return WorkItemService(SqlAlchemyWorkItemRepository(session), rules_resolver_for(session))


WorkItemServiceDep = Annotated[WorkItemService, Depends(get_work_item_service)]


def get_event_service(session: SessionDep) -> EventService:
    return EventService(SqlAlchemyEventRepository(session))


EventServiceDep = Annotated[EventService, Depends(get_event_service)]


def get_metrics_service(session: SessionDep) -> MetricsService:
    return MetricsService(
        SqlAlchemyWorkItemRepository(session),
        SqlAlchemyEventRepository(session),
        rules_resolver_for(session),
        teams=SqlAlchemyTeamRepository(session),
        projects=SqlAlchemyProjectRepository(session),
    )


MetricsServiceDep = Annotated[MetricsService, Depends(get_metrics_service)]


def dora_service_for(session: AsyncSession) -> DoraService:
    return DoraService(
        SqlAlchemyCodebaseRepository(session),
        SqlAlchemyDeploymentRepository(session),
        SqlAlchemyPullRequestRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyServiceIncidentRepository(session),
    )


def get_dora_service(session: SessionDep) -> DoraService:
    return dora_service_for(session)


DoraServiceDep = Annotated[DoraService, Depends(get_dora_service)]


def get_forecast_service(session: SessionDep) -> ForecastService:
    return ForecastService(
        SqlAlchemyWorkItemRepository(session),
        SqlAlchemyEventRepository(session),
        rules_resolver_for(session),
    )


ForecastServiceDep = Annotated[ForecastService, Depends(get_forecast_service)]


async def get_advisor_port(session: SessionDep) -> AdvisorPort:
    credential = await credential_repository_for(session).get(Integration.OPENROUTER)
    # An OpenRouter credential always carries a model; the second condition only narrows the type.
    if credential is None or credential.model is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Advisor is not configured; add an OpenRouter API key on the Connectors page",
        )
    settings = get_settings()
    return OpenRouterAdvisor(
        api_key=credential.secret,
        model=credential.model,
        self_critique=settings.advisor_self_critique,
        max_tokens=settings.advisor_max_tokens,
        timeout_seconds=settings.advisor_timeout_seconds,
    )


AdvisorPortDep = Annotated[AdvisorPort, Depends(get_advisor_port)]


def advisor_service_for(session: AsyncSession) -> AdvisorService:
    """Built outside a request too: the advice runner opens its own sessions."""
    return AdvisorService(
        get_metrics_service(session), get_forecast_service(session), dora_service_for(session)
    )


def get_advisor_service(session: SessionDep) -> AdvisorService:
    return advisor_service_for(session)


AdvisorServiceDep = Annotated[AdvisorService, Depends(get_advisor_service)]


def persona_service_for(session: AsyncSession) -> PersonaService:
    return PersonaService(
        SqlAlchemyAdviceFeedbackRepository(session),
        SqlAlchemyPersonaGuidanceRepository(session),
    )


def get_persona_service(session: SessionDep) -> PersonaService:
    return persona_service_for(session)


PersonaServiceDep = Annotated[PersonaService, Depends(get_persona_service)]


def advice_run_service_for(session: AsyncSession) -> AdviceRunService:
    return AdviceRunService(SqlAlchemyAdviceRunRepository(session))


def get_advice_run_service(session: SessionDep) -> AdviceRunService:
    return advice_run_service_for(session)


AdviceRunServiceDep = Annotated[AdviceRunService, Depends(get_advice_run_service)]


LINEAR_NOT_CONFIGURED = (
    "Linear connector is not configured; add a Linear API key on the Connectors page"
)


NOT_CONFIGURED: dict[TrackerSource, str] = {
    TrackerSource.LINEAR: LINEAR_NOT_CONFIGURED,
    TrackerSource.JIRA: (
        "Jira connector is not configured; "
        "add your Jira site, email and API token on the Connectors page"
    ),
}


async def tracker_data_source(
    session: AsyncSession, tracker: TrackerSource
) -> DeliveryDataSource | None:
    """The tracker's adapter on its stored credential, or None while none is stored."""
    if tracker is TrackerSource.LINEAR:
        credential = await credential_repository_for(session).get(Integration.LINEAR)
        if credential is None:
            return None
        return LinearDataSource(LinearGraphQLClient(credential.secret))
    credential = await credential_repository_for(session).get(Integration.JIRA)
    if credential is None:
        return None
    # A Jira credential always carries an email and a site; `or ""` only narrows the types.
    site = credential.site or ""
    return JiraDataSource(JiraClient(credential.owner or "", credential.secret, site), site)


async def linear_data_source(session: AsyncSession) -> DeliveryDataSource | None:
    """Linear's adapter; the auto-sync factory (Linear only)."""
    return await tracker_data_source(session, TrackerSource.LINEAR)


async def _configured_source(session: AsyncSession, tracker: TrackerSource) -> DeliveryDataSource:
    source = await tracker_data_source(session, tracker)
    if source is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NOT_CONFIGURED[tracker])
    return source


async def get_linear_source(session: SessionDep) -> DeliveryDataSource:
    return await _configured_source(session, TrackerSource.LINEAR)


async def get_jira_source(session: SessionDep) -> DeliveryDataSource:
    return await _configured_source(session, TrackerSource.JIRA)


LinearSourceDep = Annotated[DeliveryDataSource, Depends(get_linear_source)]
JiraSourceDep = Annotated[DeliveryDataSource, Depends(get_jira_source)]


def sync_service_for(session: AsyncSession, source: DeliveryDataSource) -> SyncService:
    """Built outside a request too: the auto-sync runner opens its own sessions."""
    return SyncService(
        source,
        SqlAlchemyOrganizationRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyProjectRepository(session),
        SqlAlchemyWorkItemRepository(session),
        SqlAlchemyEventRepository(session),
        SqlAlchemyPersonRepository(session),
    )


GITHUB_NOT_CONFIGURED = (
    "GitHub connector is not configured; add a GitHub token and owner on the Connectors page"
)


async def github_code_source(session: AsyncSession) -> CodeHostSource | None:
    """The GitHub adapter on the stored token and owner, or None while none is stored."""
    credential = await credential_repository_for(session).get(Integration.GITHUB)
    # A GitHub credential always carries an owner; the second condition only narrows the type.
    if credential is None or credential.owner is None:
        return None
    return GitHubDataSource(GitHubGraphQLClient(credential.secret), credential.owner)


async def get_code_host_source(session: SessionDep) -> CodeHostSource:
    source = await github_code_source(session)
    if source is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=GITHUB_NOT_CONFIGURED)
    return source


CodeHostSourceDep = Annotated[CodeHostSource, Depends(get_code_host_source)]


DATADOG_NOT_CONFIGURED = (
    "Datadog connector is not configured; add a Datadog API key, "
    "application key and site on the Connectors page"
)


async def datadog_source(session: AsyncSession) -> DatadogSource | None:
    """The Datadog adapter on the stored keys and site, or None while none is stored."""
    credential = await credential_repository_for(session).get(Integration.DATADOG)
    # A Datadog credential always carries both; the extra conditions only narrow the types.
    if credential is None or credential.application_key is None or credential.site is None:
        return None
    client = DatadogClient(credential.secret, credential.application_key, credential.site)
    return DatadogDataSource(client, credential.site)


async def get_datadog_source(session: SessionDep) -> DatadogSource:
    source = await datadog_source(session)
    if source is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DATADOG_NOT_CONFIGURED)
    return source


DatadogSourceDep = Annotated[DatadogSource, Depends(get_datadog_source)]


def code_sync_service_for(session: AsyncSession, source: CodeHostSource) -> CodeSyncService:
    """Built outside a request too: the sync job runner opens its own sessions."""
    return CodeSyncService(
        source,
        SqlAlchemyOrganizationRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyCodebaseRepository(session),
        SqlAlchemyPullRequestRepository(session),
        SqlAlchemyDeploymentRepository(session),
        SqlAlchemyWorkItemRepository(session),
        SqlAlchemyEventRepository(session),
    )


def incident_sync_service_for(session: AsyncSession, source: IncidentSource) -> IncidentSyncService:
    """Built outside a request too: the sync job runner opens its own sessions."""
    return IncidentSyncService(source, SqlAlchemyServiceIncidentRepository(session))


def get_codebase_service(session: SessionDep) -> CodebaseService:
    return CodebaseService(
        SqlAlchemyCodebaseRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyPullRequestRepository(session),
        SqlAlchemyDeploymentRepository(session),
    )


CodebaseServiceDep = Annotated[CodebaseService, Depends(get_codebase_service)]


def snapshot_service_for(session: AsyncSession) -> SnapshotService:
    """Built outside a request too: the recompute runner opens its own sessions."""
    work_items = SqlAlchemyWorkItemRepository(session)
    events = SqlAlchemyEventRepository(session)
    rules = rules_resolver_for(session)
    return SnapshotService(
        MetricsService(work_items, events, rules),
        ForecastService(work_items, events, rules),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyProjectRepository(session),
        work_items,
        SqlAlchemyMetricSnapshotRepository(session),
        SqlAlchemyForecastSnapshotRepository(session),
    )


def get_snapshot_service(session: SessionDep) -> SnapshotService:
    return snapshot_service_for(session)


SnapshotServiceDep = Annotated[SnapshotService, Depends(get_snapshot_service)]


def metric_rules_service_for(session: AsyncSession) -> MetricRulesService:
    return MetricRulesService(
        SqlAlchemyMetricRuleOverridesRepository(session),
        SqlAlchemyOrganizationRepository(session),
        SqlAlchemyTeamRepository(session),
        SqlAlchemyProjectRepository(session),
        SqlAlchemyWorkItemRepository(session),
    )


def get_metric_rules_service(session: SessionDep) -> MetricRulesService:
    return metric_rules_service_for(session)


MetricRulesServiceDep = Annotated[MetricRulesService, Depends(get_metric_rules_service)]


def sync_schedule_service_for(session: AsyncSession) -> SyncScheduleService:
    return SyncScheduleService(
        SqlAlchemySyncScheduleRepository(session),
        SqlAlchemyOrganizationRepository(session),
    )


def get_sync_schedule_service(session: SessionDep) -> SyncScheduleService:
    return sync_schedule_service_for(session)


SyncScheduleServiceDep = Annotated[SyncScheduleService, Depends(get_sync_schedule_service)]


SESSION_COOKIE = "atlas_session"
# The MCP facade's in-process REST calls carry this header with
# app.state.internal_token. Tool calls do not run as the token's user: the gate
# picks the server for the access level, and REST sees an internal caller, so
# writes made through MCP are not attributed to a user (ADR-0028, ADR-0032).
INTERNAL_HEADER = "X-Atlas-Internal"


def get_auth_service(request: Request, session: SessionDep) -> AuthService:
    # The throttle lives on app.state: services are per request, failures must not be.
    return AuthService(
        SqlAlchemyUserRepository(session),
        SqlAlchemyAuthSessionRepository(session),
        request.app.state.sign_in_throttle,
    )


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


def get_user_service(request: Request, session: SessionDep) -> UserService:
    return UserService(
        SqlAlchemyUserRepository(session),
        SqlAlchemyAuthSessionRepository(session),
        request.app.state.sign_in_throttle,
    )


UserServiceDep = Annotated[UserService, Depends(get_user_service)]


def mcp_token_service_for(session: AsyncSession) -> McpTokenService:
    return McpTokenService(SqlAlchemyMcpTokenRepository(session))


def get_mcp_token_service(session: SessionDep) -> McpTokenService:
    return mcp_token_service_for(session)


McpTokenServiceDep = Annotated[McpTokenService, Depends(get_mcp_token_service)]


async def get_current_user(request: Request, auth: AuthServiceDep) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    user = await auth.user_for_token(token) if token else None
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in to use Atlas")
    return user


CurrentUserDep = Annotated[User, Depends(get_current_user)]


async def require_signed_in(request: Request, auth: AuthServiceDep) -> None:
    """Router-level guard: a valid session cookie, or the MCP facade's internal header."""
    internal = request.headers.get(INTERNAL_HEADER)
    if internal is not None and secrets.compare_digest(
        internal.encode(), request.app.state.internal_token.encode()
    ):
        return
    await get_current_user(request, auth)


def require_admin(user: CurrentUserDep) -> User:
    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only administrators manage users"
        )
    return user


AdminDep = Annotated[User, Depends(require_admin)]
