import { SyncOutlined } from "@ant-design/icons";
import { Alert, Button, Flex, Typography } from "antd";

import type { SyncAction, SyncJob, Tracker } from "../api/connectors";
import { syncOutcome } from "../lib/syncOutcome";

const TRACKER_NAMES: Record<Tracker, string> = { linear: "Linear", jira: "Jira" };

/** Manual sync, matching the Team Dashboard's Sync team: icon, inline wait hint and outcome. */
export function SyncNow({
  sync,
  organizationId,
  configured,
  tracker,
  otherRunning,
}: {
  sync: SyncAction;
  organizationId: string | undefined;
  configured: boolean;
  /** This card's tracker. */
  tracker: Tracker;
  otherRunning: SyncJob | null;
}) {
  return (
    <Flex vertical gap="small">
      <Flex wrap gap="small" align="center">
        <Button
          type="primary"
          icon={<SyncOutlined />}
          disabled={!configured}
          loading={sync.running}
          onClick={() => sync.start(organizationId)}
        >
          Sync now
        </Button>
        {otherRunning !== null && (
          <Typography.Text type="secondary">
            {otherRunning.source && otherRunning.source !== tracker
              ? `A ${TRACKER_NAMES[otherRunning.source]} sync is running; its Sync now shows the result.`
              : "A sync is running; Sync now shows its result."}
          </Typography.Text>
        )}
        {sync.outcome && (
          <Typography.Text type="secondary">{syncOutcome(sync.outcome)}</Typography.Text>
        )}
      </Flex>
      {sync.error && <Alert type="error" showIcon title="Sync failed" description={sync.error} />}
    </Flex>
  );
}
