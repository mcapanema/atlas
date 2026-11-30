import base64

import httpx
import pytest

from app.domain.sync.port import DataSourceError
from app.infrastructure.connectors import retry as retry_module
from app.infrastructure.connectors.jira.client import JiraAPIError, JiraClient


@pytest.fixture
def recorded_sleeps(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    sleeps: list[float] = []

    async def fake_sleep(delay: float) -> None:
        sleeps.append(delay)

    monkeypatch.setattr(retry_module, "_sleep", fake_sleep)
    return sleeps


def _client(handler: httpx.MockTransport) -> JiraClient:
    return JiraClient("me@x.io", "s3cret-token", "acme.atlassian.net", transport=handler)


def test_jira_api_error_is_a_data_source_error() -> None:
    assert issubclass(JiraAPIError, DataSourceError)


async def test_sends_basic_auth_to_the_site() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=[{"id": "1"}])

    client = _client(httpx.MockTransport(handler))

    assert await client.get("/rest/api/3/status", {"maxResults": 5}) == [{"id": "1"}]
    request = seen[0]
    assert request.url.host == "acme.atlassian.net"
    assert request.url.path == "/rest/api/3/status"
    assert request.url.params["maxResults"] == "5"
    expected = base64.b64encode(b"me@x.io:s3cret-token").decode()
    assert request.headers["Authorization"] == f"Basic {expected}"
    assert request.headers["Accept"] == "application/json"


async def test_post_sends_json_body() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"issues": []})

    client = _client(httpx.MockTransport(handler))

    assert await client.post("/rest/api/3/search/jql", {"jql": "x"}) == {"issues": []}
    assert seen[0].method == "POST"
    assert seen[0].read() == b'{"jql":"x"}'


async def test_retries_429_with_retry_after(recorded_sleeps: list[float]) -> None:
    responses = iter(
        [httpx.Response(429, headers={"Retry-After": "3"}), httpx.Response(200, json={"a": 1})]
    )
    client = _client(httpx.MockTransport(lambda _r: next(responses)))

    assert await client.get("/x") == {"a": 1}
    assert recorded_sleeps == [3.0]


async def test_http_error_raises_with_status_and_error_messages() -> None:
    body = {"errorMessages": ["a", "b", "c", "dd"], "errors": {"jql": "bad"}}
    client = _client(httpx.MockTransport(lambda _r: httpx.Response(401, json=body)))

    with pytest.raises(JiraAPIError) as exc:
        await client.get("/x")

    assert exc.value.status == 401
    message = str(exc.value)
    assert "HTTP 401" in message
    assert "'c'" in message
    assert "dd" not in message


async def test_http_error_with_non_json_body_keeps_status() -> None:
    client = _client(httpx.MockTransport(lambda _r: httpx.Response(500, text="boom")))

    with pytest.raises(JiraAPIError) as exc:
        await client.get("/x")

    assert exc.value.status == 500


async def test_non_json_body_raises() -> None:
    client = _client(httpx.MockTransport(lambda _r: httpx.Response(200, text="<html>")))

    with pytest.raises(JiraAPIError, match="not JSON"):
        await client.get("/x")


def test_secret_not_in_repr() -> None:
    client = _client(httpx.MockTransport(lambda _r: httpx.Response(200, json={})))

    assert "s3cret-token" not in repr(client)
    assert "acme.atlassian.net" in repr(client)
