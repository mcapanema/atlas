import { Search } from "lucide-react";
import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";

import { AppSidebar } from "@/components/shell/AppSidebar";
import { ClassicLink } from "@/components/shell/ClassicLink";
import { CommandMenu } from "@/components/shell/CommandMenu";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TITLES } from "@/lib/nav";

/** Signed-in frame: sidebar, top bar, and the routed page in `<main>`. */
export function AppShell() {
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
            <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
              <Search className="size-4" aria-hidden />
              <kbd className="font-mono text-xs">⌘K</kbd>
            </span>
            <ClassicLink />
          </header>
          <div className="flex-1 p-4 md:p-6">
            <Outlet />
          </div>
        </SidebarInset>
        <CommandMenu />
      </SidebarProvider>
    </TooltipProvider>
  );
}
