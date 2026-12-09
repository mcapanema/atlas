import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { AppSidebar } from "@/components/shell/AppSidebar";
import { ClassicLink } from "@/components/shell/ClassicLink";
import { CommandMenu } from "@/components/shell/CommandMenu";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TITLES } from "@/lib/nav";

// ponytail: navigator.platform is deprecated but still the simplest Mac check; only picks the hint text.
const shortcutHint = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K");

/** Signed-in frame: sidebar, top bar, and the routed page in `<main>`. */
export function AppShell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [, segment = ""] = useLocation().pathname.split("/");
  useEffect(() => {
    const page = TITLES[segment];
    document.title = page ? `${page} · Atlas` : "Atlas";
  }, [segment]);
  return (
    <TooltipProvider>
      <SidebarProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        <AppSidebar />
        <SidebarInset id="main" tabIndex={-1}>
          <header className="flex h-12 items-center gap-2 border-b px-4">
            <SidebarTrigger />
            <div className="ml-auto">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Open command menu"
                onClick={() => setPaletteOpen(true)}
              >
                <Search aria-hidden />
                <kbd className="font-mono text-xs">{shortcutHint()}</kbd>
              </Button>
            </div>
            <ClassicLink />
          </header>
          <div className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
            <Outlet />
          </div>
        </SidebarInset>
        <CommandMenu open={paletteOpen} onOpenChange={setPaletteOpen} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
