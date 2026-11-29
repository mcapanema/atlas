import type { ConnectorStatus, SyncAction, SyncJob } from "../api/connectors";

/** The tracker sync running that this card's Sync now didn't start: not a GitHub ("code") or Datadog job. */
export function otherSyncRunning(
  status: ConnectorStatus | undefined,
  sync: SyncAction,
): SyncJob | null {
  const running = status?.running;
  if (!running || running.kind === "code" || running.kind === "datadog") return null;
  return sync.running || sync.outcome || sync.error ? null : running;
}
