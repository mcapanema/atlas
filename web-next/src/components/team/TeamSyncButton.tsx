import { RefreshCw } from "lucide-react";

import { useTeamSync } from "@/api/connectors";
import type { Team } from "@/api/teams";
import { Button } from "@/components/ui/button";
import { syncOutcome } from "@/lib/syncOutcome";

/**
 * Pulls one team's latest issues from its tracker. Nothing for a team made in
 * Atlas. A team with an external id but no recorded tracker predates the
 * tracker column and was synced from Linear (the migration's own backfill).
 */
export function TeamSyncButton({ team }: { team: Team }) {
  const tracker = team.source ?? (team.external_id ? "linear" : null);
  return tracker ? <TrackerTeamSync team={team} tracker={tracker} /> : null;
}

function TrackerTeamSync({ team, tracker }: { team: Team; tracker: "linear" | "jira" }) {
  const sync = useTeamSync(team.id, tracker);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {sync.error ? (
        <span role="alert" className="text-sm text-destructive">
          {sync.error}
        </span>
      ) : null}
      {sync.outcome ? (
        <span role="status" className="text-sm text-muted-foreground">
          {syncOutcome(sync.outcome)}
        </span>
      ) : null}
      <Button variant="outline" disabled={sync.running} onClick={() => sync.start()}>
        <RefreshCw aria-hidden className={sync.running ? "animate-spin" : undefined} />
        {sync.running ? "Syncing" : "Sync"}
      </Button>
    </div>
  );
}
