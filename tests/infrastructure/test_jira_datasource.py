import json
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from app.domain.events.entities import EventType
from app.domain.sync.source import SourceEvent, SourceProject, SourceWorkItem
from app.domain.teams.entities import TrackerSource
from app.domain.work_items.entities import WorkItemType
from app.infrastructure.connectors.jira.client import JiraAPIError, JiraClient
from app.infrastructure.connectors.jira.datasource import JiraDataSource, blocker_resolutions

SITE = "acme.atlassian.net"
STATUSES = [
    {"id": "1", "name": "To Do", "statusCategory": {"key": "new"}},
    {"id": "3", "name": "In Progress", "statusCategory": {"key": "indeterminate"}},
    {"id": "4", "name": "Done", "statusCategory": {"key": "done"}},
]
FIELDS = [
    {"id": "summary", "name": "Summary", "schema": {"type": "string"}},
    {
        "id": "customfield_10020",
        "name": "Sprint",
        "schema": {"custom": "com.pyxis.greenhopper.jira:gh-sprint"},
    },
    {"id": "customfield_10021", "name": "Flagged", "schema": {"type": "array"}},
]
PROJECTS = {"values": [{"id": "100", "name": "Ops"}, {"id": "200", "name": "Web"}], "isLast": True}
NO_CHANGELOGS: dict[str, Any] = {"issueChangeLogs": []}

Route = Callable[[httpx.Request], Any] | Any


def _datasource(
    routes: dict[str, Route], requests: list[httpx.Request] | None = None
) -> JiraDataSource:
    """Answer each path from `routes`: a JSON body, or a function of the request."""

    def handler(request: httpx.Request) -> httpx.Response:
        if requests is not None:
            requests.append(request)
        route = routes[request.url.path]
        return httpx.Response(200, json=route(request) if callable(route) else route)

    client = JiraClient("ada@acme.io", "token", SITE, transport=httpx.MockTransport(handler))
    return JiraDataSource(client, SITE)


def _work_routes(search: Route, changelogs: Route = NO_CHANGELOGS) -> dict[str, Route]:
    return {
        "/rest/api/3/project/search": PROJECTS,
        "/rest/api/3/status": STATUSES,
        "/rest/api/3/field": FIELDS,
        "/rest/api/3/search/jql": search,
        "/rest/api/3/changelog/bulkfetch": changelogs,
    }


def _body(request: httpx.Request) -> dict[str, Any]:
    body: dict[str, Any] = json.loads(request.content)
    return body


def _issue(
    issue_id: str,
    key: str,
    *,
    status: str = "1",
    level: int = 0,
    parent: dict[str, Any] | None = None,
    **fields: Any,
) -> dict[str, Any]:
    by_id = {s["id"]: s for s in STATUSES}
    return {
        "id": issue_id,
        "key": key,
        "fields": {
            "summary": f"Issue {key}",
            "status": by_id[status],
            "issuetype": {
                "name": "Epic" if level == 1 else "Story",
                "subtask": level == -1,
                "hierarchyLevel": level,
            },
            "project": {"id": "100"},
            "created": "2026-11-02T10:00:00.000+0000",
            "labels": [],
            "parent": parent,
            **fields,
        },
    }


def _results(*issues: dict[str, Any]) -> dict[str, Any]:
    return {"issues": list(issues), "isLast": True}


async def test_organization_name_from_site() -> None:
    datasource = _datasource({})

    assert await datasource.fetch_organization_name() == "Acme"
    assert datasource.source is TrackerSource.JIRA


async def test_fetch_teams_pages_until_is_last() -> None:
    def projects(request: httpx.Request) -> dict[str, Any]:
        assert request.url.params["maxResults"] == "50"
        if request.url.params["startAt"] == "0":
            return {"values": [{"id": "100", "name": "Ops"}], "isLast": False}
        assert request.url.params["startAt"] == "1"
        return {"values": [{"id": "200", "name": "Web"}], "isLast": True}

    teams = await _datasource({"/rest/api/3/project/search": projects}).fetch_teams()

    assert [(t.external_id, t.name) for t in teams] == [("100", "Ops"), ("200", "Web")]


async def test_fetch_projects_returns_epics_on_their_project() -> None:
    def search(request: httpx.Request) -> dict[str, Any]:
        assert _body(request)["jql"] == "project in (100, 200) AND issuetype in (10000)"
        return _results(_issue("900", "OPS-9", level=1))

    routes: dict[str, Route] = {
        "/rest/api/3/project/search": PROJECTS,
        "/rest/api/3/issuetype": [
            {"id": "10000", "name": "Epic", "hierarchyLevel": 1},
            {"id": "10001", "name": "Story", "hierarchyLevel": 0},
        ],
        "/rest/api/3/search/jql": search,
    }

    projects = await _datasource(routes).fetch_projects()

    assert projects == [SourceProject("900", "Issue OPS-9", ("100",))]


async def test_no_epic_type_means_no_projects() -> None:
    routes: dict[str, Route] = {
        "/rest/api/3/project/search": PROJECTS,
        "/rest/api/3/issuetype": [{"id": "10001", "name": "Story", "hierarchyLevel": 0}],
    }

    assert await _datasource(routes).fetch_projects() == []


async def test_fetch_work_items_bounded_jql_for_all_projects() -> None:
    def search(request: httpx.Request) -> dict[str, Any]:
        body = _body(request)
        assert body["jql"] == "project in (100, 200)"
        assert body["maxResults"] == 100
        assert {"status", "resolutiondate", "customfield_10020", "customfield_10021"} <= set(
            body["fields"]
        )
        assert "nextPageToken" not in body
        return _results(_issue("10001", "OPS-1"))

    items = await _datasource(_work_routes(search)).fetch_work_items()

    assert [(i.external_id, i.key) for i in items] == [("10001", "OPS-1")]


async def test_no_projects_means_no_work_items() -> None:
    routes: dict[str, Route] = {"/rest/api/3/project/search": {"values": [], "isLast": True}}

    assert await _datasource(routes).fetch_work_items() == []


async def test_team_fetch_uses_project_jql() -> None:
    def search(request: httpx.Request) -> dict[str, Any]:
        assert _body(request)["jql"] == "project = 100"
        return _results(_issue("10001", "OPS-1"))

    routes = _work_routes(search)
    del routes["/rest/api/3/project/search"]

    items = await _datasource(routes).fetch_work_items("100")

    assert len(items) == 1


async def test_search_follows_next_page_token() -> None:
    def search(request: httpx.Request) -> dict[str, Any]:
        token = _body(request).get("nextPageToken")
        if token is None:
            return {"issues": [_issue("10001", "OPS-1")], "nextPageToken": "t1", "isLast": False}
        assert token == "t1"
        return _results(_issue("10002", "OPS-2"))

    items = await _datasource(_work_routes(search)).fetch_work_items()

    assert [i.key for i in items] == ["OPS-1", "OPS-2"]


@pytest.mark.parametrize("token", ["t1", None])
async def test_repeated_next_page_token_aborts(token: str | None) -> None:
    def search(request: httpx.Request) -> dict[str, Any]:
        return {"issues": [_issue("10001", "OPS-1")], "nextPageToken": token, "isLast": False}

    with pytest.raises(JiraAPIError, match="nextPageToken"):
        await _datasource(_work_routes(search)).fetch_work_items()


async def test_changelog_bulkfetch_chunks_and_pages() -> None:
    issues = [_issue(str(10000 + n), f"OPS-{n}") for n in range(1001)]
    calls: list[dict[str, Any]] = []

    def changelogs(request: httpx.Request) -> dict[str, Any]:
        body = _body(request)
        calls.append(body)
        assert body["maxResults"] == 1000
        if len(body["issueIdsOrKeys"]) == 1000 and "nextPageToken" not in body:
            return {"issueChangeLogs": [], "nextPageToken": "c1"}
        history = {
            "id": f"h{len(calls)}",
            "created": "2026-11-03T10:00:00.000+0000",
            "items": [
                {"fieldId": "status", "field": "status", "from": "1", "to": "3"},
            ],
        }
        issue_id = body["issueIdsOrKeys"][0]
        return {"issueChangeLogs": [{"issueId": issue_id, "changeHistories": [history]}]}

    items = await _datasource(_work_routes(_results(*issues), changelogs)).fetch_work_items()

    assert [(len(c["issueIdsOrKeys"]), c.get("nextPageToken")) for c in calls] == [
        (1000, None),
        (1000, "c1"),
        (1, None),
    ]
    started = {i.external_id for i in items if any(e.type is EventType.STARTED for e in i.events)}
    assert started == {"10000", "11000"}


async def test_subtask_inherits_its_parents_epic() -> None:
    epic = _issue("900", "OPS-9", level=1)
    story = _issue(
        "901", "OPS-10", parent={"id": "900", "fields": {"issuetype": {"hierarchyLevel": 1}}}
    )
    subtask = _issue("902", "OPS-11", level=-1, parent={"id": "901", "fields": {"issuetype": {}}})
    loose = _issue("903", "OPS-12")

    items = await _datasource(
        _work_routes(_results(epic, story, subtask, loose))
    ).fetch_work_items()

    assert {i.external_id: i.project_external_id for i in items} == {
        "900": "900",
        "901": "900",
        "902": "900",
        "903": None,
    }


T1 = datetime(2026, 11, 5, 9, 0, tzinfo=UTC)
T2 = datetime(2026, 11, 8, 17, 30, tzinfo=UTC)


async def test_resolved_blocker_clears_blocked_period() -> None:
    blocker = _issue("10001", "OPS-1", status="4", resolutiondate="2026-11-08T17:30:00.000+0000")
    blocked = _issue("10002", "OPS-2")
    link = {
        "field": "Link",
        "fieldId": "issuelinks",
        "to": "OPS-1",
        "toString": "This issue is blocked by OPS-1",
    }
    changelogs = {
        "issueChangeLogs": [
            {
                "issueId": "10002",
                "changeHistories": [
                    {"id": "h1", "created": "2026-11-05T09:00:00.000+0000", "items": [link]}
                ],
            }
        ]
    }

    items = await _datasource(
        _work_routes(_results(blocker, blocked), changelogs)
    ).fetch_work_items()

    b = next(i for i in items if i.key == "OPS-2")
    blocker_events = [
        (e.external_id, e.type, e.occurred_at, e.detail)
        for e in b.events
        if e.type in (EventType.BLOCKER_ADDED, EventType.BLOCKER_CLEARED)
    ]
    assert blocker_events == [
        ("h1:blocker:added:OPS-1", EventType.BLOCKER_ADDED, T1, "OPS-1"),
        (
            f"10002:blocker-resolved:OPS-1:{T2.isoformat()}",
            EventType.BLOCKER_CLEARED,
            T2,
            "OPS-1",
        ),
    ]


def _with_blocker(*events: SourceEvent) -> SourceWorkItem:
    return SourceWorkItem(
        external_id="10002",
        title="Blocked",
        type=WorkItemType.STORY,
        state="To Do",
        team_external_id="100",
        project_external_id=None,
        created_at=T1,
        events=events,
    )


def _cleared(at: datetime) -> SourceEvent:
    return SourceEvent(
        f"10002:blocker-resolved:OPS-1:{at.isoformat()}",
        EventType.BLOCKER_CLEARED,
        at,
        detail="OPS-1",
    )


def test_blocker_resolutions_skip_cleared_or_unresolved_blockers() -> None:
    added = SourceEvent("h1", EventType.BLOCKER_ADDED, T1, detail="OPS-1")
    cleared = SourceEvent("h2", EventType.BLOCKER_CLEARED, T2, detail="OPS-1")
    later = datetime(2026, 11, 9, tzinfo=UTC)

    assert blocker_resolutions(_with_blocker(added, cleared), {"OPS-1": later}) == []
    assert blocker_resolutions(_with_blocker(added), {}) == []
    assert blocker_resolutions(_with_blocker(added), {"OPS-1": later}) == [_cleared(later)]


def test_blocker_clear_is_the_same_after_link_removed() -> None:
    # Blocked by OPS-1 at T1, OPS-1 resolved at T2, link removed at T4: a
    # sync before T4 and a rebuild after it store the same clear.
    added = SourceEvent("h1", EventType.BLOCKER_ADDED, T1, detail="OPS-1")
    t4 = datetime(2026, 11, 12, tzinfo=UTC)
    removed = SourceEvent("h4", EventType.BLOCKER_CLEARED, t4, detail="OPS-1")
    resolved = {"OPS-1": T2}

    before = blocker_resolutions(_with_blocker(added), resolved)
    after = blocker_resolutions(_with_blocker(added, removed), resolved)

    assert before == after == [_cleared(T2)]


def test_link_to_already_resolved_blocker_clears_at_once() -> None:
    t3 = datetime(2026, 11, 10, tzinfo=UTC)
    added = SourceEvent("h3", EventType.BLOCKER_ADDED, t3, detail="OPS-1")

    assert blocker_resolutions(_with_blocker(added), {"OPS-1": T2}) == [_cleared(t3)]


def test_one_clear_per_instant() -> None:
    first = SourceEvent("h1", EventType.BLOCKER_ADDED, T1, detail="OPS-1")
    again = SourceEvent("h2", EventType.BLOCKER_ADDED, T1, detail="OPS-1")

    assert blocker_resolutions(_with_blocker(first, again), {"OPS-1": T2}) == [_cleared(T2)]
