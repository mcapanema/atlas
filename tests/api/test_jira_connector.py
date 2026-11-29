import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.api.deps import (
    NOT_CONFIGURED,
    get_credential_verifier,
    get_jira_source,
    get_linear_source,
)
from app.domain.sync.source import SourceTeam
from app.domain.teams.entities import TrackerSource
from tests.api.helpers import settle, stored_status
from tests.fakes import FakeCredentialVerifier, FakeDataSource

_URL = "/api/connectors/jira/credentials"
_BODY = {"site": "acme.atlassian.net", "email": "a@acme.com", "api_token": "jira_tok_abcd1234"}


@pytest.fixture
def verifier(test_app: FastAPI) -> FakeCredentialVerifier:
    fake = FakeCredentialVerifier()
    test_app.dependency_overrides[get_credential_verifier] = lambda: fake
    return fake


async def test_put_jira_credentials_normalizes_site(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    response = await client.put(_URL, json={**_BODY, "site": "https://Acme.atlassian.net/"})

    assert response.status_code == 200
    assert stored_status(response.json()) == {
        "configured": True,
        "site": "acme.atlassian.net",
        "email": "a@acme.com",
        "hint": "…1234",
        "running": None,
    }
    assert verifier.verified[0].site == "acme.atlassian.net"
    assert verifier.verified[0].owner == "a@acme.com"


@pytest.mark.parametrize("site", ["acme.example.com", "atlassian.net"])
async def test_put_jira_credentials_rejects_non_cloud_site(
    client: AsyncClient, verifier: FakeCredentialVerifier, site: str
) -> None:
    response = await client.put(_URL, json={**_BODY, "site": site})

    assert response.status_code == 422
    assert verifier.verified == []
    assert (await client.get("/api/connectors/jira")).json()["configured"] is False


async def test_put_jira_credentials_rejects_a_site_longer_than_the_column(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    site = "a" * (64 - len(".atlassian.net") + 1) + ".atlassian.net"
    assert len(site) == 65

    response = await client.put(_URL, json={**_BODY, "site": site})

    assert response.status_code == 422
    assert verifier.verified == []
    assert (await client.get("/api/connectors/jira")).json()["configured"] is False


async def test_put_jira_credentials_rejects_an_email_longer_than_the_column(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    email = "a" * (256 - len("@acme.com")) + "@acme.com"
    assert len(email) == 256

    response = await client.put(_URL, json={**_BODY, "email": email})

    assert response.status_code == 422
    assert verifier.verified == []


async def test_put_rejects_email_without_at(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    response = await client.put(_URL, json={**_BODY, "email": "nope"})

    assert response.status_code == 422


async def test_put_without_token_keeps_stored_token(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    await client.put(_URL, json=_BODY)

    response = await client.put(
        _URL, json={"site": "globex.atlassian.net", "email": "b@globex.com"}
    )

    assert response.status_code == 200
    assert stored_status(response.json())["site"] == "globex.atlassian.net"
    assert verifier.verified[-1].secret == "jira_tok_abcd1234"
    assert verifier.verified[-1].owner == "b@globex.com"


async def test_put_without_token_and_nothing_stored_is_rejected(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    response = await client.put(_URL, json={"site": "acme.atlassian.net", "email": "a@acme.com"})

    assert response.status_code >= 400
    assert verifier.verified == []


async def test_status_never_returns_the_token(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    await client.put(_URL, json=_BODY)

    response = await client.get("/api/connectors/jira")

    assert "jira_tok_abcd1234" not in response.text
    assert response.json()["hint"] == "…1234"


async def test_delete_jira_credentials(
    client: AsyncClient, verifier: FakeCredentialVerifier
) -> None:
    await client.put(_URL, json=_BODY)

    deleted = await client.delete(_URL)

    assert deleted.json() == {
        "configured": False,
        "site": None,
        "email": None,
        "hint": None,
        "updated_at": None,
        "running": None,
    }


def _jira_source() -> FakeDataSource:
    return FakeDataSource(
        teams=[SourceTeam(external_id="jt1", name="Platform")], source=TrackerSource.JIRA
    )


async def test_jira_sync_409_until_configured(client: AsyncClient) -> None:
    response = await client.post("/api/connectors/jira/sync", json={})

    assert response.status_code == 409
    assert response.json()["detail"] == NOT_CONFIGURED[TrackerSource.JIRA]


async def test_jira_sync_starts_a_jira_job(test_app: FastAPI, client: AsyncClient) -> None:
    test_app.dependency_overrides[get_jira_source] = _jira_source
    await client.post("/api/organizations", json={"name": "Acme"})

    response = await client.post("/api/connectors/jira/sync", json={})
    await settle(test_app)

    assert response.status_code == 202
    assert (response.json()["kind"], response.json()["source"]) == ("organization", "jira")
    job = (await client.get(f"/api/connectors/jira/jobs/{response.json()['id']}")).json()
    assert (job["state"], job["source"], job["summary"]["teams"]) == ("succeeded", "jira", 1)
    # Either /jobs/{id} path returns any job.
    same = await client.get(f"/api/connectors/linear/jobs/{response.json()['id']}")
    assert same.json()["id"] == job["id"]


async def test_team_sync_of_a_jira_team_on_the_linear_route_is_422(
    test_app: FastAPI, client: AsyncClient
) -> None:
    test_app.dependency_overrides[get_jira_source] = _jira_source
    test_app.dependency_overrides[get_linear_source] = FakeDataSource
    await client.post("/api/organizations", json={"name": "Acme"})
    await client.post("/api/connectors/jira/sync", json={})
    await settle(test_app)
    (team,) = (await client.get("/api/teams")).json()

    wrong = await client.post(f"/api/connectors/linear/teams/{team['id']}/sync")
    right = await client.post(f"/api/connectors/jira/teams/{team['id']}/sync")

    assert wrong.status_code == 422
    assert "Jira" in wrong.json()["detail"]
    assert (right.status_code, right.json()["source"]) == (202, "jira")
    await settle(test_app)
