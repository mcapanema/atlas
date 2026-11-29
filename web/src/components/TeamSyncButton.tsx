import { SyncOutlined } from "@ant-design/icons";
import { Button, Space, Typography } from "antd";

import { useTeamSync, useTrackerStatus, type Tracker } from "../api/connectors";
import type { Team } from "../api/teams";
import { syncOutcome } from "../lib/syncOutcome";

/** Pulls one team's latest issues from its tracker; the dashboard refetches on success. Nothing for a team made in Atlas. */
export function TeamSyncButton({ team }: { team: Team }) {
  return team.source ? <TrackerTeamSync team={team} tracker={team.source} /> : null;
}

function TrackerTeamSync({ team, tracker }: { team: Team; tracker: Tracker }) {
  const sync = useTeamSync(team.id, tracker);
  // Every sync takes one lock (ADR-0014): someone else's running job is not tracked here.
  const statusRunning = useTrackerStatus(tracker).data?.running ?? null;
  const otherRunning = statusRunning !== null && !sync.running && !sync.outcome && !sync.error;
  // Its own wrapping row: the wait hint and the outcome sit beside the button.
  return (
    <Space wrap>
      <Button icon={<SyncOutlined />} loading={sync.running} onClick={() => sync.start()}>
        Sync team
      </Button>
      {otherRunning && (
        <Typography.Text type="secondary">
          A sync is running; Sync team shows its result.
        </Typography.Text>
      )}
      {sync.error && <Typography.Text type="danger">{sync.error}</Typography.Text>}
      {sync.outcome && (
        <Typography.Text type="secondary">{syncOutcome(sync.outcome)}</Typography.Text>
      )}
    </Space>
  );
}
