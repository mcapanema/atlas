import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AccountMenu } from "@/components/shell/AccountMenu";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { authFixture, jsonResponse, requestUrl } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";

afterEach(() => {
  vi.restoreAllMocks();
});

function renderMenu(name: string, email = "murilo@x.com") {
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = requestUrl(input);
    calls.push(url);
    return jsonResponse(url.endsWith("/sign-out") ? {} : authFixture({ name, email }));
  });
  renderWithClient(
    <TooltipProvider>
      <SidebarProvider>
        <AccountMenu />
      </SidebarProvider>
    </TooltipProvider>,
  );
  return calls;
}

describe("AccountMenu", () => {
  it("shows the email local part when the display name looks generated", async () => {
    renderMenu("brh4VYB-zdkycm7ymx");

    expect(await screen.findByRole("button", { name: /Account: murilo/ })).toHaveTextContent(
      "murilo",
    );
    expect(screen.queryByText("brh4VYB-zdkycm7ymx")).toBeNull();
  });

  it("keeps a real display name", async () => {
    renderMenu("Murilo Capanema");

    expect(await screen.findByRole("button", { name: /Murilo Capanema/ })).toBeInTheDocument();
  });

  it("signs out from the menu", async () => {
    const calls = renderMenu("Murilo");
    fireEvent.click(await screen.findByRole("button", { name: /Account/ }));

    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    await vi.waitFor(() => expect(calls.some((url) => url.endsWith("/sign-out"))).toBe(true));
  });

  it("points password changes at the classic UI", async () => {
    renderMenu("Murilo");
    fireEvent.click(await screen.findByRole("button", { name: /Account/ }));

    expect(await screen.findByRole("menuitem", { name: /Change password/ })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
