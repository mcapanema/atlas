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
});
