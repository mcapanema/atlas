# 35. Linear state moves come from state spans

Date: 2026-12-09

## Status

Accepted. Amends ADR-0011 (sync-captured flow facts: where a Linear move
comes from) and ADR-0004 (insert-only events) with a second narrow
exception; complements ADR-0013 (rebuild).

## Context

The Linear sync read state moves from `Issue.history`: each entry's
`fromState`/`toState` became one event keyed by the entry id. Linear
merges quick consecutive changes into one history entry and rewrites it
in place, with the same id. Events are insert-only by external id, so the
sync kept the first version of the entry and never saw the final move.

An earlier fix covered one case: an item whose source says done but which
has no completion event gets a synthesized completion. It misses the
others. A live check found an item done in Linear that Atlas had reopened
(it counted as WIP), an item in progress for two weeks that Atlas never
started (missing from WIP), and an item in Todo that Atlas showed in
Backlog. Linear's `Issue.stateHistory` listed every move for all three:
one `IssueStateSpan` per stay in a state, oldest first, and re-entering a
state makes a new span.

## Decision

- **Moves come from the state spans.** The issues query fetches
  `stateHistory` (paged per issue like `history`). Each span after the
  first is one move from the previous span's state into its own, at its
  `startedAt`, with the same type rules as before (STARTED, COMPLETED,
  STATE_CHANGED, and a derived STOPPED). The first span's state is the
  creation state. A span whose workflow state was deleted is skipped.
- **Content-derived ids.** A move is keyed `<issue id>:span:<startedAt>`
  (STOPPED adds `:stopped`), not by the span id, whose stability Linear
  does not document.
- **History entries keep the rest.** Labels, blocker relations and
  parent links still come from `history`; entries no longer emit moves.
- **The sync replaces stale moves.** A Linear item whose state history was
  fetched completely sets `replaces_moves`. For those items the sync
  deletes stored moves (events with an external id that enter a state, and
  derived STOPPEDs) that the source no longer returns, keeps the
  synthesized completion, and counts the items in
  `SyncSummary.moves_replaced`. A sync job with a count above zero queues
  the history recompute, as a rebuild does.
- **Jira does not change.** Its changelog entries are not rewritten, and a
  truncated changelog would drop real old moves, so Jira items never set
  `replaces_moves`.

## Consequences

- The first Linear sync after this change replaces every Linear item's
  history-entry moves with span moves in one run, and recomputes the
  snapshot history. No manual rebuild is needed.
- A later rewrite in Linear, if any, is repaired by the next sync the same
  way.
- An item whose state history was cut short (deleted mid-sync, or paging
  that did not finish) keeps its stored moves for that run.
- The work-item timeline also shows one open period for an item that never
  moved; metrics stay move-based.
- The synthesized-completion guard stays. With span moves it should rarely
  fire; removal is deferred until it is shown to be dead.
