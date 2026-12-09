# skills/

Agent Skills for using the Atlas MCP server, one folder per skill with a
`SKILL.md` (YAML frontmatter `name` + `description`, then Markdown).
`atlas-mcp` is the core skill: it owns every cross-cutting fact (scope
resolution, units, limits, write protocol) and the `## Tool catalog`.
Use-case skills open with `**REQUIRED BACKGROUND:** atlas-mcp`, list their
tools on one `**Tools:**` line, and never repeat the core's content.

- **No real company data.** The repo is public: no organization, team,
  person, project, issue key, codebase or id. Use placeholders
  (`<team-id>`, `TEAM-123`).
- Name tools bare (`list_scopes`), never with a client prefix: it differs
  per client.
- Rule names and defaults come from `get_metric_rules` at run time; do not
  copy rule values into a skill.
- `tests/test_skills.py` gates the folder: the core catalog equals the MCP
  server's tool list, every `tool(` call and `**Tools:**` name is a real
  tool, and the frontmatter rules (`name` = folder, `description` starts
  with "Use when", ≤500 chars, file under 200 lines) hold.
