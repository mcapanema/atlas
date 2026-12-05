import { RefreshCw } from "lucide-react";

import { useTeamSync } from "@/api/connectors";
import type { Team } from "@/api/teams";
import { Button } from "@/components/ui/button";
import { syncOutcome } from "@/lib/syncOutcome";

/** Pulls one team's latest issues from its tracker. Nothing for a team made in Atlas. */
export function TeamSyncButton({ team }: { team: Team }) {
  return team.source ? <TrackerTeamSync team={team} tracker={team.source} /> : null;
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
