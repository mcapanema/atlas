import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SyncAction, TrackerStatus } from "../api/connectors";
import { jsonResponse, requestUrl } from "../test/fixtures";
import { renderWithClient } from "../test/render";
import { JiraConnectorCard } from "./JiraConnectorCard";

const sync: SyncAction = {
  start: vi.fn(),
  running: false,
  outcome: undefined,
  codeOutcome: undefined,
  datadogOutcome: undefined,
  error: undefined,
  reset: vi.fn(),
};

const unconfigured: TrackerStatus = {
  configured: false,
  hint: null,
  updated_at: null,
  site: null,
  email: null,
  running: null,
};
const configured: TrackerStatus = {
  ...unconfigured,
  configured: true,
  hint: "…abcd",
  updated_at: "2026-07-01T00:00:00Z",
  site: "acme.atlassian.net",
  email: "me@acme.com",
};

afterEach(() => vi.restoreAllMocks());

function renderCard(status: TrackerStatus) {
  return renderWithClient(
    <JiraConnectorCard status={status} sync={sync} organizationId="org1" loading={false} />,
  );
}

function fill(site: string, email: string, token: string) {
  fireEvent.change(screen.getByLabelText("Site"), { target: { value: site } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("API token"), { target: { value: token } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

describe("JiraConnectorCard", () => {
  it("shows the fields, the placeholder and the help", () => {
    renderCard(unconfigured);

    expect(screen.getByText("Not configured")).toBeInTheDocument();
    expect(screen.getByLabelText("Site")).toHaveAttribute("placeholder", "acme.atlassian.net");
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("API token")).toBeInTheDocument();
    expect(screen.getByText("Atlassian account → Security → API tokens")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sync now/ })).toBeDisabled();
  });

  it("saves the site, email and token with a PUT", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => jsonResponse({ ...configured, running: null }));
    renderCard(unconfigured);

    fill("acme.atlassian.net", "me@acme.com", "tok-abcd");

    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
    const [input, init] = fetchMock.mock.calls[0];
    expect(requestUrl(input)).toBe("/api/connectors/jira/credentials");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual({
      site: "acme.atlassian.net",
      email: "me@acme.com",
      api_token: "tok-abcd",
    });
  });

  it("shows why Jira rejected the credentials", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      jsonResponse({ detail: "Jira rejected the API token" }, 422),
    );
    renderCard(unconfigured);

    fill("acme.atlassian.net", "me@acme.com", "bad");

    expect(await screen.findByText("Could not save the Jira credentials")).toBeInTheDocument();
    expect(screen.getByText("Jira rejected the API token")).toBeInTheDocument();
  });

  it("prefills the stored site and email and lets the token stay blank", () => {
    renderCard(configured);

    expect(screen.getByText("Configured")).toBeInTheDocument();
    expect(screen.getByLabelText("Site")).toHaveValue("acme.atlassian.net");
    expect(screen.getByLabelText("Email")).toHaveValue("me@acme.com");
    expect(screen.getByLabelText("API token")).toHaveAttribute(
      "placeholder",
      "Leave blank to keep the stored key",
    );
    expect(screen.getByRole("button", { name: /Sync now/ })).toBeEnabled();
  });
});
