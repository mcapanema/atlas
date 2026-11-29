import type { ConnectorStatus, SyncAction } from "../api/connectors";

/** Another sync is running that a tracker card's Sync now can show: not a GitHub ("code") or Datadog job. */
export function otherSyncRunning(status: ConnectorStatus | undefined, sync: SyncAction): boolean {
  const running = status?.running;
  return (
    !!running &&
    running.kind !== "code" &&
    running.kind !== "datadog" &&
    !sync.running &&
    !sync.outcome &&
    !sync.error
  );
}
