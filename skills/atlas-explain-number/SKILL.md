---
name: atlas-explain-number
description: Use when an Atlas number looks wrong or differs from the tracker ("Atlas shows 61 but Linear shows 29", "a diferença", "por que") - forecast remaining, throughput, cycle or lead time, WIP, deploy frequency, change failure rate - or the user asks which deployment or incident a DORA number counts.
---

# Explain an Atlas number

**REQUIRED BACKGROUND:** atlas-mcp (scope, units, limits, write protocol).

**Tools:** `get_metric_rules`, `meeting_brief`, `forecast`, `flow_trend`, `dora`, `list_codebases`, `work_item`, `list_work_items`, `aging_wip`, `get_sync_schedule`

## Overview

Most gaps between Atlas and a tracker are two correct numbers that count
different things. Find the difference in definition first; suspect a bug
only when the definitions match and the numbers still differ.

## Workflow

1. **Pin what is compared.** Write down, for both numbers:
   - Scope: Atlas team or project vs. a tracker cycle, view or filter.
   - Window: the URL's `window=<n>`, or the tool default (30 days).
   - Unit: issues vs. sub-issues; working days vs. calendar days.
   - Date: the tool's `Data as of` vs. the time the user looked.
2. **Read the rules.** `get_metric_rules(team_id=...)`. List the rules that
   change this number (see the table below).
3. **Get the Atlas number the way the page computes it.** For "remaining"
   and forecast dates, `meeting_brief` already has them, computed like the
   team page (no URL window). Use `forecast` only for a what-if
   (`remaining=`, `target_date=`). For flow and DORA numbers, pass the
   URL's `window_days`.
4. **Get the tracker number** with the tracker's MCP server, same scope.
5. **Break the number down, then find the items.** Page `list_work_items`
   (limit 200) and count open items by `[State]` to show where the number
   comes from. `[State]` is the state name; rules use state types. The usual
   mapping: Triage → `triage`, Backlog → `backlog`, Todo → `unstarted`, In
   Progress / In Review / other active states → `started`. Check that your
   count equals the Atlas total. When the gap is small (about 10 items or fewer), list the
   items in one set and not the other. `list_work_items` has no key, cycle
   or parent: compare by title, or call `work_item` for keys (one call per
   item, so only for the gap items).
6. **Conclude:** say whether both numbers are correct for their own
   definition. If a rule change would align them, name the rule and hand off
   to `atlas-metric-rules`. Do not change it here.

## Known causes

| Number | Usual cause of a gap |
|---|---|
| Forecast remaining (`meeting_brief`: `remaining=N open items`; `forecast`: `Remaining: N open items`) | The URL window does not change it. With `remaining_iterations = any`, counts every open item of the team in any iteration, not one cycle or sprint; `current` counts only the team's current iteration (plus items in none). `remaining_state_types` decides which open states count. Parents and sub-issues both count unless `count_sub_issues = False` (or `count_parent_issues = False`). Atlas cannot split stories from sub-issues (no parent field in any tool): ask the tracker. |
| Throughput (`flow_trend`, brief) | `exclude_born_done` drops items created already done; move-back, reopen and cancel rules decide what counts as delivered. |
| Cycle or lead time | Working days, not calendar days; `lead_time_start` sets the start; a parent with sub-issues starts at its first started sub-issue. |
| WIP / aging | Parent roll-up (`count_sub_issues = False`) can put a Backlog parent in WIP; see `atlas-stuck-work`. |
| Any number | A stale or failed sync: compare the brief's end date with today, then check `get_sync_schedule` (it needs the `organization_id` from `list_scopes`). |

## DORA drill-down

- `dora(team_id=..., window_days=...)` gives counts and DORA bands only. It
  does not list deployments or incidents.
- "Which deployment failed?":
  1. `list_codebases(organization_id=...)`: the team's repositories and the
     environment that counts as production.
  2. In the code host (for example a GitHub MCP server or `gh`), list the
     failed deployments to that environment in the same window.
- "Which incident counts?": read `incident_source` and
  `incident_label_names`. With `auto`, Atlas reads Datadog incidents when
  any match the team's services, else tracker issues with an incident
  label. Find those issues in the tracker.
- DORA has no standard window. The Atlas default is 30 days; say so when the
  user asks.

## Example

User: "The team page says 61 remaining, but our current cycle has 29."

1. Scope: `remaining_iterations = any` and `remaining_state_types` include
   backlog, so Atlas counts every open team item; the user counted one
   cycle. Unit: `count_sub_issues = True (built-in)`, so sub-issues count;
   the user counted stories.
2. Answer: both are correct. 61 = all open team items, stories and
   sub-issues. 29 = stories in the cycle.
3. Ways to align, through `atlas-metric-rules`: `remaining_iterations =
   current` (only the current cycle), and `count_sub_issues = False`
   (stories only). For a one-off answer, `forecast(team_id=...,
   remaining=29)`.

## Common mistakes

| Mistake | Fix |
|---|---|
| Compare a 7-day view with the 30-day default | Pass the same `window_days` to flow and DORA tools |
| Pass the URL window to `forecast` | The page's forecast uses `forecast_history_days`; a 7-day history gives wild dates |
| Call a gap a bug before reading the rules | Rules first, then the items |
| Change a rule to "fix" the number | Explain; changes go through `atlas-metric-rules` with a confirmation |
