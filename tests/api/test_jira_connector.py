import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.api.deps import get_credential_verifier
from tests.api.helpers import stored_status
from tests.fakes import FakeCredentialVerifier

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
