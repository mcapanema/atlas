---
name: atlas-stuck-work
description: Use when the user asks what work is stuck, aging, blocked or too old in Atlas ("parado", "bloqueado", "aging WIP"), why an item shows in Aging WIP, which item adds time to a workflow state (time in state, bottleneck), or wants follow-ups per assignee.
---

# Stuck work with Atlas

**REQUIRED BACKGROUND:** atlas-mcp (scope, units, limits, write protocol).

**Tools:** `aging_wip`, `work_item`, `get_metric_rules`, `list_people`, `get_sync_schedule`

## Overview

`aging_wip` lists every in-progress item with its age. Its header gives the
aging line: a percentile of cycle time over the recent history (both are
team rules). An item is flagged `[over p85]` (or the team's percentile) when
it is older than the line, and `[blocked]` when it is blocked now.

## Workflow

1. `aging_wip(team_id=...)` (or `project_id`). Quote the header line. The
   line uses `aging_history_days`, not the URL window: say so if the user's
   URL has `window=`.
2. For each flagged item, and each item whose state looks wrong for WIP
   (Done, Backlog): `work_item(work_item_id=<id from the list>)`. It gives
   the tracker link and key, labels, each state period, and blocked
   periods. Its periods are **calendar** days; the `aging_wip` age is
   working days.
3. Say where the time went: which state held the item longest, and how much
   of it was blocked.
4. If the user asks per person: group by assignee. `list_people` maps
   person ids to the names Atlas shows.

## "Why is this item here?" — check in this order

Read `get_metric_rules(team_id=...)` first; the answer is usually a rule.

1. **A Backlog or Todo item in Aging WIP.** Read `count_sub_issues` and
   `count_parent_issues`. When `count_sub_issues = False`, a parent issue
   starts when its first sub-issue starts, even while the parent still sits
   in Backlog. That is by design. The fix is in the tracker: move the
   parent to its in-progress state. Atlas follows on the next sync.
2. **An item marked blocked.** Atlas does not say which signal fired.
   Check the enabled `blocked_*` rules against what `work_item` shows: a
   label (`blocked_label_names`, `blocked_label_pattern`) or a state name
   (`blocked_state_names`, `blocked_state_pattern`). If neither matches and
   `blocked_by_relations` is on, it is a tracker "blocked by" relation:
   Atlas does not show relations, so name the blocking issue from the
   tracker's MCP server, or say you inferred it.
3. **Time in a state the user does not expect.** `work_item` shows each
   state period. The tracker cannot change past state history, only the
   current state. A rolled-up parent can show time in Todo or Backlog
   between its first sub-issue start and its own move.
4. **Wait time vs work time.** `wait_state_names` lists the states that
   count as wait (for example review or deploy queues). Blocked time is a
   separate signal.
5. **The item shows Done but is still in the list.** Read its `work_item`
   timeline first. If a period after Done ends in `now` (for example moved
   back to a deploy-wait state), the item went back to work: the
   `move_back_ends_wip`, `done_then_reopened` and `wait_state_names` rules
   apply, and the action is in the tracker. Only if the timeline ends at
   Done, check the last sync (`get_sync_schedule`): the data may be stale.
   If the state and the timeline still disagree, report both.

To change a rule, use `atlas-metric-rules`.

## Report

One line per item, oldest first:

`TEAM-123 (link) — assignee — state — 9.0 working days (line 4.0) — cause — suggested action`

End with a count: how many items are over the line, how many blocked, and
how many have no assignee.

## Common mistakes

| Mistake | Fix |
|---|---|
| Quote `work_item` days as working days | They are calendar days; `aging_wip` ages are working days |
| Explain a Backlog item as a bug | Check the parent roll-up rules first |
| Call `work_item` for every item | Flagged items and items in an odd state; when there are many, group them (see `atlas-meeting-prep`) |
| Blame a stale sync first | Read the item's timeline first |
| Tell the user to edit past state history | Not possible; only the current state can change |
