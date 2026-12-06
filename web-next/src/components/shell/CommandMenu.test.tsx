import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CommandMenu } from "@/components/shell/CommandMenu";
import { authFixture, jsonResponse, requestUrl } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";

const TEAMS = [
  { id: "t1", name: "Payments" },
  { id: "t2", name: "Platform" },
];

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function Where() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

function Harness() {
  const [open, setOpen] = useState(false);
  return <CommandMenu open={open} onOpenChange={setOpen} />;
}

function renderMenu() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    requestUrl(input).endsWith("/api/teams") ? jsonResponse(TEAMS) : jsonResponse({}, 404),
  );
  renderWithClient(
    <>
      <Harness />
      <Where />
    </>,
  );
}

describe("CommandMenu", () => {
  it("opens on meta+k", async () => {
    renderMenu();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.keyDown(document, { key: "k", metaKey: true });

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("opens on ctrl+k and closes on a second press", async () => {
    renderMenu();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("dialog");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lists teams and navigates", async () => {
    renderMenu();
    fireEvent.keyDown(document, { key: "k", metaKey: true });

    fireEvent.click(await screen.findByText("Payments"));

    expect(screen.getByRole("status")).toHaveTextContent("/teams?team=t1");
    expect(window.localStorage.getItem("atlas-last-team")).toBe("t1");
  });

  it("jumps to a page", async () => {
    renderMenu();
    fireEvent.keyDown(document, { key: "k", metaKey: true });

    fireEvent.click(await screen.findByText("Connectors"));

    expect(screen.getByRole("status")).toHaveTextContent("/connectors");
  });

  it("lists no people", async () => {
    renderMenu();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await screen.findByText("Payments");

    const items = screen.getAllByRole("option").map((el) => el.textContent);
    expect(items).toEqual([
      ...["Executive", "Teams", "Projects", "Work Items", "Advisor", "Meetings"],
      ...["Organizations", "Connectors", "Metric rules", "AI access"],
      "Payments",
      "Platform",
    ]);
  });

  it("lists no people even for an admin who can fetch the users", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = requestUrl(input);
      if (url.endsWith("/api/auth/session")) return jsonResponse(authFixture());
      if (url.endsWith("/api/teams")) return jsonResponse(TEAMS);
      if (url.endsWith("/api/users")) {
        return jsonResponse([
          { id: "u1", name: "Zelda Fitzgerald", email: "zelda@acme.com", is_admin: false },
          { id: "u2", name: "Ravi Chandra", email: "ravi@acme.com", is_admin: false },
        ]);
      }
      return jsonResponse({}, 404);
    });
    renderWithClient(<Harness />);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await screen.findByText("Payments");

    const text = screen.getByRole("dialog").textContent ?? "";
    for (const person of ["Zelda", "Fitzgerald", "Ravi", "Chandra", "acme.com"]) {
      expect(text).not.toContain(person);
    }
    expect(spy.mock.calls.some(([input]) => requestUrl(input).endsWith("/api/users"))).toBe(false);
  });
});
