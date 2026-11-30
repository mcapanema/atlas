"""incident source tracker

Revision ID: c4e8d2f6a1b3
Revises: b7c3a9d1e4f2
Create Date: 2026-11-29 11:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c4e8d2f6a1b3"
down_revision: str | Sequence[str] | None = "b7c3a9d1e4f2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_rules = sa.table(
    "metric_rule_overrides", sa.column("id", sa.Uuid()), sa.column("overrides", sa.JSON())
)


def _rename(old: str, new: str) -> None:
    connection = op.get_bind()
    for row_id, overrides in connection.execute(sa.select(_rules.c.id, _rules.c.overrides)).all():
        if isinstance(overrides, dict) and overrides.get("incident_source") == old:
            connection.execute(
                sa.update(_rules)
                .where(_rules.c.id == row_id)
                .values(overrides={**overrides, "incident_source": new})
            )


def upgrade() -> None:
    """Upgrade schema; the rule no longer names Linear, it names the team's tracker."""
    _rename("linear", "tracker")


def downgrade() -> None:
    """Downgrade schema."""
    _rename("tracker", "linear")
