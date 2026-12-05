import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/theme/ThemeProvider";

describe("ThemeToggle", () => {
  it("toggles mode", () => {
    window.localStorage.setItem("atlas-theme", "light");
    render(
      <ThemeProvider>
        <TooltipProvider>
          <SidebarProvider>
            <ThemeToggle />
          </SidebarProvider>
        </TooltipProvider>
      </ThemeProvider>,
    );

    act(() => screen.getByRole("button", { name: "Switch to dark mode" }).click());

    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByRole("button", { name: "Switch to light mode" })).toBeInTheDocument();
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });
});
