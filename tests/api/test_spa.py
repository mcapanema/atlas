from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.infrastructure import static
from app.main import create_app


async def test_spa_root_served_when_dist_exists(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>Atlas</title>")
    monkeypatch.setattr(static, "WEB_DIST", dist)

    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://localhost") as client:
        root = await client.get("/")
        unknown = await client.get("/organizations")  # client-side route → SPA fallback
        missing_api = await client.get("/api/does-not-exist")

    assert root.status_code == 200
    assert "Atlas" in root.text
    assert unknown.status_code == 200  # SPA fallback, not 404
    assert missing_api.status_code == 404  # API namespace is never masked by the SPA


def _dist(root: Path, marker: str) -> Path:
    (root / "assets").mkdir(parents=True)
    (root / "index.html").write_text(f"<!doctype html><title>{marker}</title>")
    return root


async def test_next_spa_served_beside_classic(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    next_dist = _dist(tmp_path / "next", "NextMarker")
    (next_dist / "assets" / "app.js").write_text("console.log(1)")
    monkeypatch.setattr(static, "WEB_DIST", _dist(tmp_path / "web", "ClassicMarker"))
    monkeypatch.setattr(static, "NEXT_DIST", next_dist)

    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://localhost") as client:
        root = await client.get("/next")
        deep = await client.get("/next/teams")
        asset = await client.get("/next/assets/app.js")
        missing_asset = await client.get("/next/assets/missing.js")
        classic = await client.get("/")
        missing_api = await client.get("/api/does-not-exist")

    assert root.status_code == 200
    assert "NextMarker" in root.text
    assert deep.status_code == 200
    assert "NextMarker" in deep.text
    assert asset.status_code == 200
    assert "console.log" in asset.text
    assert missing_asset.status_code == 404
    assert classic.status_code == 200
    assert "ClassicMarker" in classic.text
    assert missing_api.status_code == 404


async def test_next_spa_absent_is_noop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(static, "WEB_DIST", _dist(tmp_path / "web", "ClassicMarker"))
    monkeypatch.setattr(static, "NEXT_DIST", tmp_path / "missing")

    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://localhost") as client:
        response = await client.get("/next")

    assert response.status_code == 200
    assert "ClassicMarker" in response.text
