import { fireEvent, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/shell/AppShell";
import { authFixture, jsonResponse } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { ThemeProvider } from "@/theme/ThemeProvider";

afterEach(() => {
  vi.restoreAllMocks();
});

function showShell() {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(authFixture()));
  renderWithClient(
    <ThemeProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<p>page body</p>} />
        </Route>
      </Routes>
    </ThemeProvider>,
  );
}

describe("AppShell", () => {
  it("wraps the page in nav, main landmark and a tab title", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(authFixture()));
    renderWithClient(
      <ThemeProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<p>page body</p>} />
          </Route>
        </Routes>
      </ThemeProvider>,
      "/teams",
    );

    expect(await screen.findByRole("main")).toHaveTextContent("page body");
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("Teams · Atlas");
  });

  it("puts Skip to content first in tab order, and it targets main", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(authFixture()));
    renderWithClient(
      <ThemeProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<p>page body</p>} />
          </Route>
        </Routes>
      </ThemeProvider>,
    );
    await screen.findByRole("main");
    // jsdom has no Tab key: the first tabbable element in document order is the first stop.
    const first = document.querySelector("a[href], button, input, [tabindex='0']");
    expect(first).toBe(screen.getByRole("link", { name: "Skip to content" }));
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("opens the command menu from the top-bar button", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(authFixture()));
    renderWithClient(
      <ThemeProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<p>page body</p>} />
          </Route>
        </Routes>
      </ThemeProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Open command menu" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it.each([
    ["MacIntel", "⌘K"],
    ["iPhone", "⌘K"],
    ["Win32", "Ctrl K"],
    ["Linux x86_64", "Ctrl K"],
  ])("shows the command-menu hint for %s as %s", async (platform, hint) => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    showShell();

    expect(await screen.findByRole("button", { name: "Open command menu" })).toHaveTextContent(
      hint,
    );
  });
});
