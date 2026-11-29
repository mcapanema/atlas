"""DeliveryDataSource adapter backed by Jira Cloud's REST v3 API.

Issues come from the enhanced search (`POST /search/jql`, `nextPageToken`),
their changelogs from the bulk changelog fetch (≤1000 issue ids per call).

ponytail: external ids are Jira's numeric ids, unique per site only. Pointing
the credential at another site on an install with synced Jira data collides
on them; wipe the data, or prefix ids by site, if that is ever needed.
"""

from collections.abc import Iterable, Mapping
from dataclasses import replace
from datetime import datetime
from typing import Any

from app.domain.events.entities import EventType
from app.domain.sync.source import SourceEvent, SourceProject, SourceTeam, SourceWorkItem
from app.domain.teams.entities import TrackerSource
from app.domain.work_items.entities import StateType
from app.infrastructure.connectors.graphql import map_tolerantly
from app.infrastructure.connectors.jira.client import JiraAPIError, JiraClient
from app.infrastructure.connectors.jira.mapping import (
    JiraContext,
    map_epic,
    map_issue,
    map_project,
)

# ponytail: 1000 pages per loop ≈ 100k issues per sync, as the Linear
# adapter's ceiling; raise it if a site exceeds it.
_MAX_PAGES = 1000
_PROJECT_PAGE = 50
_SEARCH_PAGE = 100
_CHANGELOG_CHUNK = 1000

_SPRINT_SCHEMA = "com.pyxis.greenhopper.jira:gh-sprint"
_ISSUE_FIELDS = (
    "summary",
    "status",
    "issuetype",
    "priority",
    "assignee",
    "labels",
    "parent",
    "created",
    "resolutiondate",
    "resolution",
    "project",
)
_RESOLVED = (StateType.COMPLETED, StateType.CANCELED)


class JiraDataSource:
    def __init__(self, client: JiraClient, site: str) -> None:
        self._client = client
        self._site = site

    @property
    def source(self) -> TrackerSource:
        return TrackerSource.JIRA

    async def fetch_organization_name(self) -> str:
        return self._site.split(".")[0].capitalize()

    async def fetch_teams(self) -> list[SourceTeam]:
        return map_tolerantly(await self._projects(), map_project, "project", vendor="Jira")

    async def fetch_projects(self) -> list[SourceProject]:
        types = await self._client.get("/rest/api/3/issuetype")
        epic_types = sorted({str(t["id"]) for t in types if t.get("hierarchyLevel") == 1})
        project_ids = [str(p["id"]) for p in await self._projects()]
        if not epic_types or not project_ids:
            return []
        jql = f"project in ({', '.join(project_ids)}) AND issuetype in ({', '.join(epic_types)})"
        epics = await self._paged_search(jql, ["summary", "project"])
        return map_tolerantly(epics, map_epic, "epic", vendor="Jira")

    async def fetch_work_items(self, team_external_id: str | None = None) -> list[SourceWorkItem]:
        if team_external_id is not None:
            jql = f"project = {team_external_id}"
        else:
            project_ids = [str(p["id"]) for p in await self._projects()]
            if not project_ids:
                return []
            jql = f"project in ({', '.join(project_ids)})"
        sprint_field, flagged_field = await self._custom_fields()
        fields = [*_ISSUE_FIELDS, *(f for f in (sprint_field, flagged_field) if f)]
        issues = await self._paged_search(jql, fields)
        changelogs = await self._changelogs([str(n["id"]) for n in issues if n.get("id")])
        ctx = JiraContext(
            site=self._site,
            statuses=await self._statuses(),
            sprint_field=sprint_field,
            flagged_field=flagged_field,
            epic_of=_epic_of(issues),
        )
        items = map_tolerantly(
            issues,
            lambda node: map_issue(node, changelogs.get(str(node["id"]), []), ctx),
            "issue",
            vendor="Jira",
        )
        resolved_at = _resolved_at(items, issues)
        return [_with_blocker_resolutions(item, resolved_at) for item in items]

    async def _statuses(self) -> dict[str, tuple[str, str]]:
        # ponytail: /status lists the site's statuses as they are now; a status
        # deleted since a changelog named it reads as having no state type.
        statuses = await self._client.get("/rest/api/3/status")
        return {
            str(s["id"]): (s["name"], (s.get("statusCategory") or {}).get("key", ""))
            for s in statuses
        }

    async def _custom_fields(self) -> tuple[str | None, str | None]:
        """The site's (sprint, flagged) custom field ids; None when absent."""
        fields = await self._client.get("/rest/api/3/field")
        sprint = next(
            (f["id"] for f in fields if (f.get("schema") or {}).get("custom") == _SPRINT_SCHEMA),
            None,
        )
        flagged = next((f["id"] for f in fields if f.get("name") == "Flagged"), None)
        return sprint, flagged

    async def _projects(self) -> list[dict[str, Any]]:
        values: list[dict[str, Any]] = []
        for _ in range(_MAX_PAGES):
            page = await self._client.get(
                "/rest/api/3/project/search",
                {"startAt": len(values), "maxResults": _PROJECT_PAGE},
            )
            values.extend(page["values"])
            if page.get("isLast", True):
                return values
            if not page["values"]:
                raise JiraAPIError("Jira project search returned an empty page; aborting")
        raise JiraAPIError(f"Jira project search exceeded {_MAX_PAGES} pages; aborting")

    async def _paged_search(self, jql: str, fields: list[str]) -> list[dict[str, Any]]:
        body = {"jql": jql, "fields": fields, "maxResults": _SEARCH_PAGE}
        pages = await self._token_pages("/rest/api/3/search/jql", body, "search")
        return [issue for page in pages for issue in page["issues"]]

    async def _changelogs(self, issue_ids: list[str]) -> dict[str, list[dict[str, Any]]]:
        histories: dict[str, list[dict[str, Any]]] = {}
        for start in range(0, len(issue_ids), _CHANGELOG_CHUNK):
            body = {
                "issueIdsOrKeys": issue_ids[start : start + _CHANGELOG_CHUNK],
                "maxResults": _CHANGELOG_CHUNK,
            }
            for page in await self._token_pages(
                "/rest/api/3/changelog/bulkfetch", body, "changelog"
            ):
                for log in page["issueChangeLogs"]:
                    histories.setdefault(str(log["issueId"]), []).extend(log["changeHistories"])
        return histories

    async def _token_pages(
        self, path: str, body: dict[str, Any], what: str
    ) -> list[dict[str, Any]]:
        """Every page of a `nextPageToken` endpoint; last when `isLast`, else when no token."""
        pages: list[dict[str, Any]] = []
        token: str | None = None
        for _ in range(_MAX_PAGES):
            page = await self._client.post(
                path, {**body, **({"nextPageToken": token} if token else {})}
            )
            pages.append(page)
            next_token = page.get("nextPageToken")
            if page.get("isLast", next_token is None):
                return pages
            token = _next_token(next_token, token, what)
        raise JiraAPIError(f"Jira {what} pagination exceeded {_MAX_PAGES} pages; aborting")


def _next_token(token: object, sent: str | None, what: str) -> str:
    """The token for the next page; raise when there is none or it repeats.

    A page that is not last but gives no new token would make the loop fetch
    the same page again until the page ceiling.
    """
    if not token or token == sent:
        raise JiraAPIError(f"Jira {what} pagination returned no new nextPageToken; aborting")
    return str(token)


def _level(node: Mapping[str, Any]) -> object:
    return ((node.get("fields") or {}).get("issuetype") or {}).get("hierarchyLevel")


def _parent(node: Mapping[str, Any]) -> Mapping[str, Any]:
    parent: Mapping[str, Any] = (node.get("fields") or {}).get("parent") or {}
    return parent


def _own_epic(issue_id: str, node: Mapping[str, Any]) -> str | None:
    """The issue itself when an epic, else its parent when that is an epic."""
    if _level(node) == 1:
        return issue_id
    parent = _parent(node)
    return str(parent["id"]) if parent.get("id") and _level(parent) == 1 else None


def _epic_of(issues: list[dict[str, Any]]) -> dict[str, str]:
    """Issue id → its epic's id; a sub-task takes its (fetched) parent's epic."""
    by_id = {str(node["id"]): node for node in issues if node.get("id")}
    epic_of: dict[str, str] = {}
    for issue_id, node in by_id.items():
        epic = _own_epic(issue_id, node)
        parent_id = str(_parent(node).get("id"))
        if epic is None and parent_id in by_id:
            epic = _own_epic(parent_id, by_id[parent_id])
        if epic is not None:
            epic_of[issue_id] = epic
    return epic_of


def _resolved_at(items: list[SourceWorkItem], issues: list[dict[str, Any]]) -> dict[str, datetime]:
    """Key → resolution time of the fetched items that are done or canceled."""
    resolution = {
        str(node.get("id")): (node.get("fields") or {}).get("resolutiondate") for node in issues
    }
    resolved: dict[str, datetime] = {}
    for item in items:
        when = resolution.get(item.external_id)
        if item.key and when and item.state_type in _RESOLVED:
            try:
                resolved[item.key] = datetime.fromisoformat(when)
            except (TypeError, ValueError):
                continue
    return resolved


def _with_blocker_resolutions(
    item: SourceWorkItem, resolved_at: Mapping[str, datetime]
) -> SourceWorkItem:
    cleared = blocker_resolutions(item, resolved_at)
    if not cleared:
        return item
    return replace(item, events=(*item.events, *cleared))


def blocker_resolutions(
    issue: SourceWorkItem, resolved_at: Mapping[str, datetime]
) -> list[SourceEvent]:
    """BLOCKER_CLEARED when each "blocked by" link's blocker is resolved.

    Jira keeps the link after the blocker is done, so the blocked period
    would never end; the resolution ends it instead. For each add at t_add of
    a blocker resolved at R, the clear lands at max(R, t_add), unless a real
    clear for that blocker falls in (t_add, that instant]. The rule reads only
    events up to the clear, so a later sync or rebuild stores the same clear
    (ADR-0013). The ids are deterministic and deduped within the item.

    ponytail: `resolved_at` holds only this fetch's items, so a blocker
    outside it (another team, on a team sync) never clears; the next org
    sync adds the event.
    """
    clears: dict[str, SourceEvent] = {}
    for add in issue.events:
        resolved = resolved_at.get(add.detail or "")
        if add.type is not EventType.BLOCKER_ADDED or add.detail is None or resolved is None:
            continue
        at = max(resolved, add.occurred_at)
        if _cleared_in(issue.events, add.detail, add.occurred_at, at):
            continue
        external_id = f"{issue.external_id}:blocker-resolved:{add.detail}:{at.isoformat()}"
        clears.setdefault(
            external_id,
            SourceEvent(external_id, EventType.BLOCKER_CLEARED, at, detail=add.detail),
        )
    return list(clears.values())


def _cleared_in(events: Iterable[SourceEvent], key: str, after: datetime, until: datetime) -> bool:
    """A real BLOCKER_CLEARED of `key` falls in (after, until]."""
    return any(
        e.type is EventType.BLOCKER_CLEARED and e.detail == key and after < e.occurred_at <= until
        for e in events
    )
