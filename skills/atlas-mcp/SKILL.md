---
name: atlas-mcp
description: Use when calling any Atlas MCP tool (list_scopes, meeting_brief, aging_wip, forecast, get_metric_rules, ...), when the user shares an Atlas URL (/teams?team=..., /projects?project=..., /work-items/...), or asks about a team's delivery, flow metrics, WIP, forecast, bugs or DORA in Atlas ("como está o time", "métricas", "previsão", "WIP").
---

# Using the Atlas MCP server

## Overview

Atlas computes flow metrics, delivery health, aging WIP, Monte Carlo
forecasts, bug metrics and DORA metrics from synced issue-tracker (Linear,
Jira) and code-host data. Every tool returns compact text. Quote the numbers
from that text; do not recompute them.

## 1. Resolve the scope first

- **An Atlas URL already carries the ids.** Use them and skip `list_scopes`:
  - `/teams?team=<team-id>&window=<n>` → `team_id=<team-id>`, `window_days=<n>`
  - `/projects?project=<project-id>` → `project_id=<project-id>`
  - `/work-items/<work-item-id>` → `work_item(work_item_id=<work-item-id>)`
- **Otherwise call `list_scopes()` once per conversation** and reuse its ids.
  It also lists each team's sprint length and each project's team ids, and
  the organization ids that org-level tools need.
- **Match names exactly first.** An exact name match (any case) wins: use it
  and name the team in the answer; if other names also contain the term,
  name them too so the user can correct you. One partial match only: use
  it and name it. Match teams against team lines and projects against
  project lines; a project with the same word does not make a team name
  ambiguous. A name that matches no team, or partly matches several: show the
  close matches and ask. Never guess an id.
- `list_scopes` output is long (every project too). Call it once and keep
  the ids you need.
- **Scope arguments:**
  - Most tools take exactly one of `team_id` / `project_id`.
  - Team only: `bug_metrics`, `dora`.
  - Rules take `team_id` or `organization_id`, never a project.

## 2. Start broad, drill down on request

For any "how is the team doing" question, call `meeting_brief(...)` first. It
already holds flow metrics, the lead-time distribution, the forecast, DORA
(team only), delivery health, and aging WIP with item ids and assignees.
Then call one drill-down tool per follow-up question. Do not call every tool
up front. When a use-case skill below fits the question, its first call
wins over this rule (for example `atlas-stuck-work` starts with
`aging_wip`).

## 3. Read the rules before you explain a metric

Call `get_metric_rules(team_id=...)` before any "why" or "how is this
counted" answer. Each line reads `name = value (source)`, where the source is
`built-in`, `workspace` or `team override`. Name the rule and its source in
the answer. Never state a rule's default from memory: read it.

## 4. Units and windows

- Metric durations are **working days**: the team's `working_days`,
  `holidays` and `timezone` rules decide which time counts.
- **Exception: `work_item` prints calendar days** (`8.0d` for a period that
  `aging_wip` shows as 6.0 working days). Label which unit you quote.
- Windows are trailing **calendar** days that end at the data date. The
  default is 30 days. `flow_trend` defaults to 90.
- When the user's URL has `window=<n>`, pass `window_days=<n>` to
  `meeting_brief`, `dora` and `flow_trend`. Different windows give
  different numbers.
- **Do not pass the URL window to `forecast`.** The team page's forecast
  ignores the page window and uses the `forecast_history_days` rule, and
  so does `meeting_brief`'s forecast. Pass `window_days` to `forecast` only
  when the user asks for a different throughput history.
- The aging line (`aging_wip`, the brief's aging section) has its own
  window: `aging_history_days`. The URL window does not change it.

## 5. Ids and tracker keys

- Atlas ids are UUIDs, not tracker keys.
- `work_item(...)` prints the tracker URL, which holds the key (`TEAM-123`).
  Name items to the user by key and link, not by UUID. Other tools print
  only ids and titles, so a key costs one `work_item` call: open the items
  that need a decision (about 10 at most), and name the rest by title. A
  title prefix like `ABC-005` is part of the title, not the key.
- No tool maps a tracker key to an Atlas id. Start from the ids that
  `aging_wip` or `meeting_brief` print, or page `list_work_items` and match
  the title.

## 6. Limits

- `list_work_items` has **no state or type filter**. It returns every item,
  Done and Duplicate included.
  - Keep `limit` at 200 or lower: 500 items overflowed client limits.
  - Page with `offset` until the line `Showing N of TOTAL` says you are done.
  - Filter lines yourself by `(bug)`, `(task)` or `[State]`.
- Prefer `aging_wip` (open, in-progress items) or `bug_metrics` (counts)
  when they answer the question.
- `aging_wip` lists at most 50 items, oldest first, then `... and N more`;
  it has no paging. `meeting_brief` lists fewer. Say how many you could not
  see.
- `forecast` prints no data date; take it from `meeting_brief` or
  `flow_trend`.
- No tool shows tracker relations ("blocked by") or sub-issue lists. Check
  those in the tracker's MCP server.
- Atlas stores no description or comment text. For that, use the tracker's
  own MCP server (for example Linear) with the key from `work_item`.

## 7. Data freshness

- `flow_trend` prints `Data as of ...`. `get_sync_schedule(organization_id)`
  prints the last sync run and its error, if any.
- If the data looks stale or the last run failed, tell the user.
- Call `run_sync(organization_id=...)` only when the user asks or agrees. It
  waits up to 45 s per tracker. If it answers "still running", call it again
  later: the second call attaches to the running sync.

## 8. Writes

- Write tools exist only on a read-write token: `update_metric_rules`,
  `recompute_metric_history`, `set_sync_schedule`,
  `set_person_display_name`, `map_codebase`.
- **Check for them before you offer a change.** A name that is listed but
  not loaded yet (a deferred tool) counts as present. If the name is
  nowhere in your tools, the connection is read-only: say so up front, give
  the change to make in the Atlas web UI (or ask for a read-write token),
  and do not ask the user to confirm a write you cannot make.
- **Before any write:** show the current value, the new value and its effect,
  then wait for an explicit yes.
- `set_sync_schedule` replaces the whole schedule. Read `get_sync_schedule`
  first and send every field again.
- After a write, quote the reply line that shows the new value.
- For metric rules, follow `atlas-metric-rules`.

## 9. Errors

| Error text | Do this |
|---|---|
| unknown id / 404 | Call `list_scopes` again; the id is wrong or gone. |
| "not configured" / 409 | Call `connector_status` and tell the user which connector to set up. |
| "Provide exactly one of ..." | Fix the arguments yourself; do not ask the user. |
| "sync failed: ..." | Quote the error; it comes from the tracker or the network. |

## 10. Answer style

- Answer in the user's language.
- Lead with the answer. Then give the numbers that back it, each with its
  unit and window ("p85 cycle time 6.0 working days, last 30 days").
- Name items by tracker key and link.
- When a tool says the sample is small ("Sample below N: treat as
  indicative"), say so.
- Do not paste a raw tool dump unless the user asks for verbatim output.

## MCP prompts

The server also offers the prompts `daily_standup`, `retrospective` and
`planning`. The `atlas-meeting-prep` skill follows the same flow.

## Use-case skills

- `atlas-meeting-prep`: standup, retrospective, planning, status update.
- `atlas-stuck-work`: aging WIP, blocked items, "why is this item here".
- `atlas-metric-rules`: read, change, undo rules; history recompute.
- `atlas-explain-number`: explain an Atlas number or reconcile it with the tracker.

## Tool catalog

R = read-only, W = needs a read-write token, S = syncs data (any token).

| Tool | Scope args | R/W | Use for |
|---|---|---|---|
| `list_scopes` | none | R | Organizations, teams (with sprint length) and projects with ids |
| `meeting_brief` | team_id \| project_id, window_days | R | One-call digest: flow, lead time, forecast, DORA, health, aging WIP |
| `aging_wip` | team_id \| project_id | R | Every in-progress item with age, flagged over the aging line or blocked |
| `list_work_items` | team_id \| project_id, limit, offset | R | Page through all items (id, state, type, title) |
| `work_item` | work_item_id | R | One item: tracker link, labels, state timeline (when it has state events), blocked time |
| `forecast` | team_id \| project_id, remaining, target_date, window_days | R | Monte Carlo completion dates; what-ifs for scope and target date |
| `forecast_accuracy` | team_id \| project_id | R | How often past forecasts hit their p50 and p85 dates |
| `flow_trend` | team_id \| project_id, window_days | R | Throughput per bucket over time, with the data date |
| `bug_metrics` | team_id | R | Bug volumes, open bugs, fix times by priority |
| `dora` | team_id, window_days | R | Deploy frequency, change lead time, change failure rate, time to restore |
| `get_metric_rules` | team_id \| organization_id | R | Rules in force with their source, and the history recompute status |
| `update_metric_rules` | team_id \| organization_id, changes | W | Change rules; null makes a rule inherit again |
| `recompute_metric_history` | organization_id | W | Rebuild every scope's metric history with the current rules |
| `get_sync_schedule` | organization_id | R | Automatic sync schedule, last run and its outcome |
| `set_sync_schedule` | organization_id, enabled, days, window_start, window_end, interval_minutes, timezone | W | Replace the automatic sync schedule |
| `run_sync` | organization_id | S | Pull fresh tracker data now, then capture snapshots |
| `list_people` | organization_id | R | People work is assigned to, with ids and shown names |
| `set_person_display_name` | person_id, display_name | W | Set the name Atlas shows for a person; blank clears it |
| `list_codebases` | organization_id | R | Codebases with team mapping and production environment |
| `map_codebase` | codebase_id, team_id, production_environment | W | Map a codebase to a team and name its production environment |
| `connector_status` | none | R | Which connectors are configured (never shows a key) |
