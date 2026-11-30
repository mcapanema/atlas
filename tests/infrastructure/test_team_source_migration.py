from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text

from app.config import get_settings


def test_team_source_backfills_linear_for_synced_teams(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sync `def`: migrations/env.py calls asyncio.run()."""
    db_path = tmp_path / "source.db"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    get_settings.cache_clear()
    config = Config("alembic.ini")
    engine = create_engine(f"sqlite:///{db_path}")
    synced, by_hand = uuid4().hex, uuid4().hex
    try:
        command.upgrade(config, "ada7777b86fc")
        with engine.begin() as connection:
            for team_id, name, external_id in (
                (synced, "Synced", "lin_1"),
                (by_hand, "Hand", None),
            ):
                connection.execute(
                    text(
                        "INSERT INTO teams (id, organization_id, name, external_id, created_at)"
                        " VALUES (:id, :org, :name, :ext, '2026-10-01 00:00:00')"
                    ),
                    {"id": team_id, "org": uuid4().hex, "name": name, "ext": external_id},
                )
        command.upgrade(config, "head")
        with engine.connect() as connection:
            rows = connection.execute(text("SELECT id, source FROM teams")).all()
            sources: dict[str, str | None] = {r[0]: r[1] for r in rows}
    finally:
        engine.dispose()
        get_settings.cache_clear()

    assert sources == {synced: "linear", by_hand: None}
