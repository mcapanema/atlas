import { Alert, Badge, Card, Flex, Select, Typography } from "antd";
import { useState } from "react";

import {
  useTrackerStatus,
  useTrackerSync,
  type ConnectorStatus,
  type SyncAction,
} from "../api/connectors";
import { useOrganizations, type Organization } from "../api/organizations";
import { AutoSyncCard } from "../components/AutoSyncCard";
import { DatadogConnectorCard } from "../components/DatadogConnectorCard";
import { CredentialsSection } from "../components/CredentialsSection";
import { GitHubConnectorCard } from "../components/GitHubConnectorCard";
import { JiraConnectorCard } from "../components/JiraConnectorCard";
import { OpenRouterCard } from "../components/OpenRouterCard";
import { SyncNow } from "../components/SyncNow";
import { SyncStatus } from "../components/SyncStatus";
import { otherSyncRunning } from "../lib/otherSyncRunning";

function SetupAlert() {
  return (
    <Alert
      type="warning"
      showIcon
      title="No issue tracker is configured"
      description="Add a Linear personal API key (Linear → Settings → Security & access → Personal API keys) or a Jira site and API token below. Until then Sync now is off and scheduled syncs fail."
    />
  );
}

function OrganizationPicker({
  organizations,
  value,
  onChange,
  canBootstrap,
}: {
  organizations: Organization[];
  value: string | undefined;
  onChange: (organizationId: string) => void;
  canBootstrap: boolean;
}) {
  if (organizations.length > 0) {
    return (
      <Select
        aria-label="Organization"
        style={{ width: 260 }}
        value={value}
        onChange={onChange}
        options={organizations.map((org) => ({ value: org.id, label: org.name }))}
      />
    );
  }
  return canBootstrap ? (
    <Alert
      type="info"
      showIcon
      title="No organization yet — the first sync will create one from your Linear workspace or Jira site."
    />
  ) : null;
}

function LinearCard({
  status,
  sync,
  organizationId,
  loading,
}: {
  status: ConnectorStatus | undefined;
  sync: SyncAction;
  organizationId: string | undefined;
  loading: boolean;
}) {
  const configured = status?.configured ?? false;
  // A dot plus a word: the state never rides on color alone. The key's hint
  // shows above the form.
  const badge = configured ? (
    <Badge status="success" text="Configured" />
  ) : (
    <Badge status="default" text="Not configured" />
  );
  return (
    <Card title="Linear" loading={loading} extra={loading ? null : badge}>
      <Flex vertical gap="middle">
        {organizationId && <SyncStatus organizationId={organizationId} />}
        <SyncNow
          sync={sync}
          organizationId={organizationId}
          configured={configured}
          tracker="linear"
          otherRunning={otherSyncRunning(status, sync)}
        />
        {status && (
          <CredentialsSection
            integration="linear"
            label="Linear"
            fields={[
              { name: "api_key", label: "Linear API key", secret: true, stored: status.hint },
            ]}
            initial={{}}
            status={status}
          />
        )}
      </Flex>
    </Card>
  );
}

/** Whether no tracker, or at least one, is configured; both false while a status is unknown. */
function trackerSetup(linear: ConnectorStatus | undefined, jira: ConnectorStatus | undefined) {
  return {
    noTracker: linear?.configured === false && jira?.configured === false,
    anyTracker: linear?.configured === true || jira?.configured === true,
  };
}

function ConnectorsWorkspace({
  linear,
  jira,
  organizations,
}: {
  linear: ReturnType<typeof useTrackerStatus>;
  jira: ReturnType<typeof useTrackerStatus>;
  organizations: ReturnType<typeof useOrganizations>;
}) {
  const [organizationId, setOrganizationId] = useState<string>();
  // Owned here, not in SyncNow, so picking another organization can clear
  // the last outcome; a first sync that creates the organization keeps it.
  const linearSync = useTrackerSync("linear");
  const jiraSync = useTrackerSync("jira");
  const pickOrganization = (id: string) => {
    linearSync.reset();
    jiraSync.reset();
    setOrganizationId(id);
  };
  const orgList = organizations.data ?? [];
  // Default to the first organization once loaded; the picker can override.
  const selectedOrgId = organizationId ?? orgList[0]?.id;
  const { noTracker, anyTracker } = trackerSetup(linear.data, jira.data);
  const loading = linear.isLoading || jira.isLoading || organizations.isLoading;
  return (
    <Flex vertical gap="middle">
      {noTracker && <SetupAlert />}
      {!loading && (
        <OrganizationPicker
          organizations={orgList}
          value={selectedOrgId}
          onChange={pickOrganization}
          canBootstrap={anyTracker}
        />
      )}
      <LinearCard
        status={linear.data}
        sync={linearSync}
        organizationId={selectedOrgId}
        loading={loading}
      />
      <JiraConnectorCard
        status={jira.data}
        sync={jiraSync}
        organizationId={selectedOrgId}
        loading={loading}
      />
      {/* Keyed: another organization's outcome must not carry over. Siblings
          need distinct keys, or React keeps stale copies on the next render. */}
      <GitHubConnectorCard key={`github:${selectedOrgId}`} organizationId={selectedOrgId} />
      <DatadogConnectorCard key={`datadog:${selectedOrgId}`} organizationId={selectedOrgId} />
      {selectedOrgId && (
        // Keyed: another organization's save result must not carry over.
        <AutoSyncCard key={`auto-sync:${selectedOrgId}`} organizationId={selectedOrgId} />
      )}
      <OpenRouterCard />
    </Flex>
  );
}

export function ConnectorsPage() {
  const linear = useTrackerStatus("linear");
  const jira = useTrackerStatus("jira");
  const organizations = useOrganizations();
  const loadError = linear.error ?? jira.error ?? organizations.error;
  return (
    <div className="page-settings">
      <Typography.Title level={3}>Connectors</Typography.Title>
      <Typography.Paragraph type="secondary">
        Where Atlas gets its delivery data. Sync now pulls the latest from each tracker (Linear or
        Jira), Sync GitHub pulls pull requests and deployments, Sync Datadog pulls services,
        deployments and incidents; auto sync keeps them fresh on a schedule (GitHub and Datadog
        once, after at least one tracker syncs, when configured). Keys are entered here, checked
        with the provider before they are saved, and stored encrypted.
      </Typography.Paragraph>
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title="Failed to load connector status"
          description={loadError.message}
        />
      ) : (
        <ConnectorsWorkspace linear={linear} jira={jira} organizations={organizations} />
      )}
    </div>
  );
}
