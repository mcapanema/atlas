---
name: atlas-meeting-prep
description: Use when preparing a team meeting or update from Atlas data - daily standup ("daily"), retrospective ("retro", "retrospectiva"), planning ("planejamento", "can we finish by"), sprint review, or a status update for a manager ("how is the team doing", "como está o time").
---

# Meeting prep with Atlas

**REQUIRED BACKGROUND:** atlas-mcp (scope, units, limits, write protocol).

**Tools:** `list_scopes`, `meeting_brief`, `aging_wip`, `work_item`, `forecast`, `forecast_accuracy`, `flow_trend`, `get_sync_schedule`, `get_metric_rules`

## Overview

`meeting_brief` is the one call behind every meeting. Each meeting below
adds at most one or two drill-down calls. Ground every point in a number
from the tools, and say plainly when the data cannot answer a question.

First resolve the team (Atlas URL or `list_scopes`), as `atlas-mcp` says.

## Daily standup

1. `meeting_brief(team_id=...)`.
2. Only if the brief flags items over the aging line or blocked:
   `aging_wip(team_id=...)` for the full list.
3. Report, in this order:
   - Items over the aging line: key + link, assignee, age in working days.
   - Blocked items.
   - WIP compared with the recent completion rate.
4. Keep it to 10 bullets or fewer, ordered by what needs a decision in the
   meeting. For the "why" behind one stuck item, use `atlas-stuck-work`.
5. Get keys with `work_item` only for single items you put on the agenda
   (about 10 at most). A group needs no keys.
6. **When most WIP is over the line** (for example 70 of 76), still call
   `aging_wip`, but do not list items. Group them by pattern (same age, same
   assignee or none, same title prefix), give one bullet per group, and
   recommend a board clean-up. Say that `aging_wip` shows 50 items at most.
7. **When ages look extreme** (months) or blocked time is 0 with flow
   efficiency 1.00, check `get_sync_schedule` and `get_metric_rules` before
   you blame the team: the data may be stale, or no blocked or wait signal
   is set up (`blocked_label_names`, `blocked_state_names`,
   `wait_state_names` empty).

Reading the brief: quote completions from its `completed=` line. Its health
risk line counts items "blocked or aging" together; blocked time is its own
line. The flow cycle-time p85 (brief window) and the aging line (aging
history) are two different p85 values: name each with its window.

## Retrospective

1. Get the sprint length from `list_scopes` (`(sprint 14d)` on the team
   line), unless the user gives the dates.
2. `meeting_brief(team_id=..., window_days=<sprint length>)`.
3. Compare with the 30-day default: lead time, flow efficiency, blocked
   time, and the weakest delivery-health components. Call
   `meeting_brief(team_id=...)` with no window for the baseline.
4. Propose 2 or 3 discussion topics. Each topic quotes one number and is an
   open question for the team, not a verdict.
5. Say where the window is too small to trust a trend (few completed items,
   "Sample below N").

## Planning

1. `meeting_brief(team_id=...)`.
2. Ask for the planned scope (item count) and/or the target date.
3. `forecast(team_id=..., remaining=<count>, target_date=<YYYY-MM-DD>)`.
4. Report the p50, p85 and p95 dates and the confidence of the target date.
5. Recommend a commitment at p85, not p50: at p50, half the outcomes are
   later.
6. Say what to drop or move to make the plan realistic.
7. If the user asks how far to trust the forecast: `forecast_accuracy(team_id=...)`.

The forecast counts the same unit as throughput. If the user's "items" are
stories but the team counts sub-issues, see `atlas-explain-number`.

## Status update for a manager

1. `meeting_brief(team_id=...)` and `flow_trend(team_id=...)`.
2. Write one short paragraph: three numbers (throughput trend, cycle time,
   forecast p85), one risk, one action.
3. For a project that spans teams, use `project_id`; `dora` stays per team.

## Common mistakes

| Mistake | Fix |
|---|---|
| Call every drill-down tool before the brief | Brief first; drill down only on a flag or a question |
| Quote p50 as the commitment date | Commit at p85; show p50 as "likely at best" |
| Mix windows across numbers | Use one window for the whole meeting and state it. The aging line (`aging_history_days`) and the forecast (`forecast_history_days`) keep their own windows: name them. |
| Name items by UUID | Use the tracker key and link from `work_item` |
