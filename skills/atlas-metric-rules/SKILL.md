---
name: atlas-metric-rules
description: Use when the user asks how an Atlas metric is configured or wants to change it ("regra", "configuração") - count only stories and not sub-issues, blocked labels or states, wait states, working days, holidays, aging percentile, incident labels - or asks to undo a rule, recompute history ("recalcular") or whether the recompute is done.
---

# Metric rules in Atlas

**REQUIRED BACKGROUND:** atlas-mcp (scope, units, limits, write protocol).

**Tools:** `get_metric_rules`, `update_metric_rules`, `recompute_metric_history`

## Overview

Metric rules decide how every Atlas metric counts. Each rule has a value at
three levels: built-in, workspace (organization) and team override. A
change rewrites the scope's metric history in the background.

## Read

`get_metric_rules(team_id=...)` or `get_metric_rules(organization_id=...)`.

- Each line: `name = value (source)`, with source `built-in`, `workspace`
  or `team override`.
- The last line: `History recompute: idle`, `running`, or
  `failed — <error>`.

## Change — always in this order

1. Read the current value and its source (`get_metric_rules` works on any
   token). If it already has the wanted value, say so and stop.
2. **Check that you can write.** The server gives `update_metric_rules`
   only to a read-write token. A tool whose name is listed but not loaded
   yet (a deferred tool) counts as present. If the name is nowhere in your
   tools, the connection is read-only: give the current value and the
   change to make on the Atlas Metric rules page (or ask for a read-write
   token), and stop. Do not ask them to confirm a change you cannot make;
   if they say yes anyway, repeat that the connection is read-only.
3. Tell the user: the rule, the current value, the new value, which metrics
   change, and that the history recomputes.
4. Wait for an explicit yes. Do not write before it.
5. `update_metric_rules(team_id=..., changes={"<rule>": <value>})`.
6. Quote the changed line from the reply, for example
   `count_sub_issues = False (team override)`.

Change the team unless the user says "all teams" or "workspace"; then use
`organization_id`. A team override wins over the workspace value.

## Undo

`update_metric_rules(team_id=..., changes={"<rule>": null})`. The rule
inherits again; the reply shows `(workspace)` or `(built-in)`. On a
read-only connection, tell the user to use "Reset to default" on the rule's
row in the Atlas Metric rules page.

## History recompute

- A rule change starts the recompute itself. Do not call
  `recompute_metric_history` after a rule change.
- To check it, call `get_metric_rules` again and read the last line.
  `idle` after `running` means done. `failed` gives the error: quote it.
- `recompute_metric_history(organization_id=...)` is only for a rebuild
  without a rule change (the user asks for it). It is a write: confirm first.

## Validation errors

The API refuses invalid values and combinations, for example a number out
of range, or `count_parent_issues` and `count_sub_issues` both off. Quote
the message to the user. Do not retry with a guessed value.

## Which rule answers which question

Rule names only; read the values with `get_metric_rules`.

| Question | Rules |
|---|---|
| Count only stories, not sub-issues | Set `count_sub_issues` to false and leave `count_parent_issues` on. A sub-issue whose parent is in scope then leaves every metric (throughput, cycle and lead time, WIP, aging, forecast); the parent starts with its first started sub-issue. |
| Which open items the forecast counts | `remaining_state_types`, `remaining_iterations` (`any`, or only the team's current iteration) |
| Which label makes an item a bug (or another type) | `type_labels` |
| Ignore items older than the team's start | `tracked_since` |
| What counts as blocked | `blocked_label_names`, `blocked_label_pattern`, `blocked_state_names`, `blocked_state_pattern`, `blocked_by_relations` |
| Which states are waiting, not working | `wait_state_names` |
| Calendar for durations | `timezone`, `working_days`, `holidays` |
| Aging line | `aging_percentile`, `aging_history_days` |
| Forecast history | `forecast_history_days` |
| When lead time starts | `lead_time_start` |
| Reopen, move back, cancel cases | `move_back_ends_wip`, `restart_clock_after_move_back`, `reopen_completion`, `done_then_canceled`, `done_then_reopened`, `canceled_then_reopened`, `exclude_born_done` |
| DORA incidents | `incident_label_names`, `incident_source` |
| Delivery health score | `healthy_min`, `warning_min`, `health_min_sample`, `predictability_floor`, `stability_*`, `weight_*` |
| Daily vs weekly throughput bars | `daily_bucket_max_days` |
| Retrospective window (changes no metric) | `sprint_length_days` |

When the user asks what a rule does, explain it from its name and the
current value, then show the metric before and after when you can (for
example `forecast` remaining).

## Common mistakes

| Mistake | Fix |
|---|---|
| Write without a confirmation | Show current → new, then wait for yes |
| Change the workspace when the user meant one team | Default to `team_id` |
| Call `recompute_metric_history` after a rule change | The change already started it |
| Say the recompute is done without checking | Read the last line of `get_metric_rules` |
