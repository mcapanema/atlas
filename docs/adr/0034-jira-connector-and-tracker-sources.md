# 34. Jira connector and tracker sources

Date: 2026-11-29

## Status

Accepted. Extends ADR-0005 (connectors), ADR-0014 (auto sync) and ADR-0022
(background sync jobs) from one tracker to several.

## Context

Atlas read one tracker, Linear. Many teams track delivery in Jira. The
domain already held vendor-neutral `Source*` snapshots and a
`DeliveryDataSource` port, but the sync, the routes, auto sync, the MCP
`run_sync` tool and the `incident_source` rule all assumed Linear.

## Decision

- **Jira Cloud only.** The credential is the site host (`acme.atlassian.net`),
  the Atlassian account email and an API token, sent as Basic auth
  `email:token` against REST v3. Data Center is not supported.
- **A Jira project becomes an Atlas Team.**
- **An Epic becomes an Atlas Project.** The epic is also synced as a work
  item (a parent); the team's `count_parent_issues` rule decides whether it
  counts.
- **Linear and Jira coexist in one organization.** Each team remembers its
  source (`teams.source`, `TrackerSource`). A sync runs per tracker
  (`POST /api/connectors/{linear|jira}/sync` and
  `.../teams/{id}/sync`); pruning and `last_synced_at` stamping stay inside
  the tracker that ran, so a Jira sync never prunes or stamps a Linear team.
- **Auto sync and the MCP `run_sync` run each configured tracker in turn.**
  One tracker's failure, including a source-construction error or a refused
  start, is recorded as `"<Label>: <error>"` and never stops the other. Only
  auto sync chains the GitHub and Datadog follow-ups, once, when at least one
  tracker succeeded; `run_sync` does not run them. Only one tracker sync runs
  at a time, so when `run_sync` still sees a tracker's job running after its
  wait, it does not start the next one: that tracker is reported as pending
  ("waits for the Linear sync; call run_sync again"), not failed, and the
  call raises only for real failures.
- **`incident_source` is `auto` / `tracker` / `datadog`.** `tracker` means
  the team's own tracker. A migration rewrote stored `"linear"` to
  `"tracker"`; writes and imported rule files still accept the legacy
  `"linear"`.

### Mapping

Jira statuses map by status category (new, indeterminate, done) to the same
state types Linear uses. A done-category status whose name is in a built-in
list of cancel names reads as canceled. An issue created directly in such a
status is CANCELED at creation (`{id}:created-canceled`). The Flagged field
maps to BLOCKED. "is blocked by" links map to blocker events. A sprint maps
to the work item's iteration.

Jira records no link resolution, so blocker clears are synthesized: for each
"is blocked by" link added at t_add to a blocker resolved at R, a
BLOCKER_CLEARED is emitted at max(R, t_add), unless a real clear falls in
between. A rebuild always yields the same result. Incremental syncs keep a
clear once emitted, so a blocker reopened and resolved again keeps its
earlier clear until the next rebuild yields the later one. A link
to an already-done blocker clears at once. A blocker outside the fetch, for
example on a team sync, does not clear until the next organization sync.

## Known ceilings

Each is a `ponytail:` note in the code.

- The cancel-name list is built in; a custom cancel resolution reads as
  done (`connectors/jira/mapping.py`).
- Link wording is English "is blocked by"; the upgrade path is to match the
  `Blocks` link type id.
- A status deleted from the site reads as no state type.
- External ids are Jira's numeric ids, unique per site. Pointing the
  credential at another site on an install with synced Jira data collides on
  them.

## Consequences

- Events stay insert-only with deterministic external ids (ADR-0004), so a
  fix to the Jira mapping reaches stored data only through a rebuild sync
  (ADR-0013).
- A new tracker is a `connectors/<vendor>/` package, a `TrackerSource` value,
  a credential, and a sync route pair; sync, auto sync and MCP iterate the
  configured trackers.
- Linear teams and data are untouched; the only data changes are the
  `incident_source` rename and the nullable `teams.source` column.
