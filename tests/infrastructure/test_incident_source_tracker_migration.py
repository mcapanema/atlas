import json
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text

from app.config import get_settings

AT = "2026-11-29 00:00:00"
BEFORE = "b7c3a9d1e4f2"


def test_migration_rewrites_linear_incident_source(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "incident-source.db"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    get_settings.cache_clear()
    config = Config("alembic.ini")
    layers = {
        "linear": {"incident_source": "linear", "timezone": "UTC"},
        "datadog": {"incident_source": "datadog"},
        "none": {"timezone": "UTC"},
    }
    ids = {name: uuid4() for name in layers}
    engine = create_engine(f"sqlite:///{db_path}")

    def stored() -> dict[str, dict[str, object]]:
        with engine.connect() as connection:
            return {
                name: json.loads(
                    connection.execute(
                        text("SELECT overrides FROM metric_rule_overrides WHERE id = :id"),
                        {"id": ids[name].hex},
                    ).scalar_one()
                )
                for name in layers
            }

    try:
        command.upgrade(config, BEFORE)
        with engine.begin() as connection:
            for name, layer in layers.items():
                org = uuid4()
                connection.execute(
                    text("INSERT INTO organizations (id, name, created_at) VALUES (:id, 'O', :at)"),
                    {"id": org.hex, "at": AT},
                )
                connection.execute(
                    text(
                        "INSERT INTO metric_rule_overrides (id, organization_id, team_id,"
                        " overrides, recompute_state, updated_at)"
                        " VALUES (:id, :org, NULL, :ov, 'idle', :at)"
                    ),
                    {"id": ids[name].hex, "org": org.hex, "ov": json.dumps(layer), "at": AT},
                )
        command.upgrade(config, "head")
        upgraded = stored()
        command.downgrade(config, BEFORE)
        downgraded = stored()
    finally:
        engine.dispose()
        get_settings.cache_clear()

    assert upgraded["linear"] == {"incident_source": "tracker", "timezone": "UTC"}
    assert upgraded["datadog"] == layers["datadog"]
    assert upgraded["none"] == layers["none"]
    assert downgraded == layers
