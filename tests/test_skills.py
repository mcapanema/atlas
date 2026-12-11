"""The Agent Skills in skills/ stay in step with the MCP server's tools."""

import re
from pathlib import Path

from app.domain.auth.entities import McpAccess
from app.main import create_app

ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = ROOT / "skills"
CORE = SKILLS_DIR / "atlas-mcp" / "SKILL.md"

_CALL = re.compile(r"`([a-z][a-z_]+)\(")
_TICKED = re.compile(r"`([a-z][a-z_]+)`")
_ROW = re.compile(r"^\|\s*`([a-z][a-z_]+)`\s*\|")
_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


async def tool_names() -> set[str]:
    server = create_app().state.mcp_servers[McpAccess.READ_WRITE]
    return {t.name for t in await server.list_tools()}


def atlas_skills() -> list[Path]:
    return sorted(SKILLS_DIR.glob("atlas-*/SKILL.md"))


def frontmatter(path: Path) -> dict[str, str]:
    lines = path.read_text().splitlines()
    assert lines[0] == "---", path
    end = lines.index("---", 1)
    pairs = (line.split(":", 1) for line in lines[1:end])
    return {key.strip(): value.strip() for key, value in pairs}


def catalog_names(path: Path) -> set[str]:
    """Tool names in the first cell of each row under '## Tool catalog'."""
    section = path.read_text().split("## Tool catalog", 1)[1].split("\n## ", 1)[0]
    return {m.group(1) for line in section.splitlines() if (m := _ROW.match(line))}


def mentioned_tools(text: str) -> set[str]:
    """Every `name(` call, and every `name` on a '**Tools:**' line."""
    names = set(_CALL.findall(text))
    for line in text.splitlines():
        if line.startswith("**Tools:**"):
            names |= set(_TICKED.findall(line))
    return names


async def test_core_catalog_matches_the_tool_list() -> None:
    assert catalog_names(CORE) == await tool_names()


def test_every_atlas_skill_has_valid_frontmatter() -> None:
    skills = atlas_skills()
    assert len(skills) >= 1
    for path in skills:
        meta = frontmatter(path)
        assert meta["name"] == path.parent.name, path
        assert re.fullmatch(r"atlas-[a-z0-9-]+", meta["name"]), path
        assert meta["description"].startswith("Use when"), path
        assert len(meta["description"]) <= 500, path
        assert len(path.read_text().splitlines()) < 200, path


async def test_skills_name_only_real_tools() -> None:
    real = await tool_names()
    for path in atlas_skills():
        assert mentioned_tools(path.read_text()) <= real, path


def test_skills_use_bare_tool_names_and_no_ids() -> None:
    for path in atlas_skills():
        text = path.read_text()
        assert "mcp__" not in text, path
        assert not _UUID.search(text), path


def test_mentioned_tools_reads_calls_and_tools_lines() -> None:
    text = (
        "Call `aging_wip(team_id)`.\n**Tools:** `list_scopes`, `forecast`\nSee `count_sub_issues`."
    )
    assert mentioned_tools(text) == {"aging_wip", "list_scopes", "forecast"}
