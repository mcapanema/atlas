import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppSidebar } from "@/components/shell/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authFixture, jsonResponse } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { ThemeProvider } from "@/theme/ThemeProvider";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function renderSidebar(route = "/", admin = true) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(authFixture({ is_admin: admin })));
  renderWithClient(
    <ThemeProvider>
      <TooltipProvider>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </TooltipProvider>
    </ThemeProvider>,
    route,
  );
}

describe("AppSidebar", () => {
  it("renders the four groups in order", async () => {
    renderSidebar();
    await screen.findByRole("link", { name: "Users" });

    const labels = ["Overview", "Delivery", "Intelligence", "Setup"].map((name) =>
      screen.getByText(name),
    );
    labels.slice(1).forEach((el, i) => {
      expect(labels[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it("marks the active route", async () => {
    renderSidebar("/teams");
    const teams = await screen.findByRole("link", { name: "Teams" });

    expect(teams).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Projects" })).not.toHaveAttribute("aria-current");
  });

  it("hides Users from a member", async () => {
    renderSidebar("/", false);
    await screen.findByRole("link", { name: "Executive" });
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());

    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
  });

  it("reopens the last team from the Teams link", async () => {
    window.localStorage.setItem("atlas-last-team", "team-a");
    renderSidebar("/");

    expect(await screen.findByRole("link", { name: "Teams" })).toHaveAttribute(
      "href",
      "/teams?team=team-a",
    );
  });
});
