"""Minimal REST v3 client for Jira Cloud.

Auth is HTTP Basic (account email + API token) against the site host
(`<name>.atlassian.net`). Retries live in the shared `send_with_retries`.
"""

import base64
from collections.abc import Awaitable, Callable, Mapping
from typing import Any

import httpx

from app.domain.sync.port import DataSourceError
from app.infrastructure.connectors.retry import send_with_retries

_MAX_ERRORS_SHOWN = 3


class JiraAPIError(DataSourceError):
    """The Jira API returned an HTTP error or an unusable body."""


class JiraClient:
    def __init__(
        self,
        email: str,
        api_token: str,
        site: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._site = site
        self._base_url = f"https://{site}"
        basic = base64.b64encode(f"{email}:{api_token}".encode()).decode()
        self._headers = {"Authorization": f"Basic {basic}", "Accept": "application/json"}
        self._transport = transport

    def __repr__(self) -> str:
        return f"JiraClient(site={self._site!r})"

    async def get(self, path: str, params: Mapping[str, str | int] | None = None) -> Any:
        return await self._request(
            lambda http: http.get(self._base_url + path, params=params, headers=self._headers)
        )

    async def post(self, path: str, body: dict[str, Any]) -> Any:
        return await self._request(
            lambda http: http.post(self._base_url + path, json=body, headers=self._headers)
        )

    async def _request(self, send: Callable[[httpx.AsyncClient], Awaitable[httpx.Response]]) -> Any:
        response = await send_with_retries(
            send,
            vendor="Jira",
            error=JiraAPIError,
            transport=self._transport,
            delay_headers=("Retry-After",),
        )
        return self._parse(response)

    def _parse(self, response: httpx.Response) -> Any:
        status = response.status_code
        try:
            payload = response.json()
        except ValueError as exc:
            if not response.is_success:
                raise JiraAPIError(f"Jira API returned HTTP {status}", status=status) from exc
            raise JiraAPIError("Jira response is not JSON") from exc
        if not response.is_success:
            body = payload if isinstance(payload, dict) else {}
            errors = body.get("errors")
            messages = [
                *(body.get("errorMessages") or []),
                *(errors.values() if isinstance(errors, dict) else []),
            ][:_MAX_ERRORS_SHOWN]
            detail = f": {messages}" if messages else ""
            raise JiraAPIError(f"Jira API returned HTTP {status}{detail}", status=status)
        return payload
