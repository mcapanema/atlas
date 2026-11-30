import { Badge, Card, Flex } from "antd";

import type { SyncAction, TrackerStatus } from "../api/connectors";
import { CredentialsSection } from "./CredentialsSection";
import { otherSyncRunning } from "../lib/otherSyncRunning";
import { SyncNow } from "./SyncNow";

export function JiraConnectorCard({
  status,
  sync,
  organizationId,
  loading,
}: {
  status: TrackerStatus | undefined;
  sync: SyncAction;
  organizationId: string | undefined;
  loading: boolean;
}) {
  const configured = status?.configured ?? false;
  // A dot plus a word: the state never rides on color alone.
  const badge = configured ? (
    <Badge status="success" text="Configured" />
  ) : (
    <Badge status="default" text="Not configured" />
  );
  return (
    <Card title="Jira" loading={loading} extra={loading ? null : badge}>
      <Flex vertical gap="middle">
        <SyncNow
          sync={sync}
          organizationId={organizationId}
          configured={configured}
          tracker="jira"
          otherRunning={otherSyncRunning(status, sync)}
        />
        {status && (
          <CredentialsSection
            integration="jira"
            label="Jira"
            fields={[
              { name: "site", label: "Site", placeholder: "acme.atlassian.net" },
              { name: "email", label: "Email" },
              {
                name: "api_token",
                label: "API token",
                secret: true,
                stored: status.hint,
                help: "Atlassian account → Security → API tokens",
              },
            ]}
            initial={{ site: status.site ?? "", email: status.email ?? "" }}
            status={status}
          />
        )}
      </Flex>
    </Card>
  );
}
