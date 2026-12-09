import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { useAuthStatus } from "@/api/auth";
import { useTeams } from "@/api/teams";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useLastTeam } from "@/lib/lastTeam";
import { navFor } from "@/lib/nav";

/**
 * ⌘K / Ctrl+K palette: jump to a page or a team. It holds no people and no
 * work-item search (backend follow-up F4/F28).
 */
export function CommandMenu({
  open,
  onOpenChange: setOpen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const isAdmin = useAuthStatus().data?.user?.is_admin === true;
  const teams = useTeams().data ?? [];
  const [, setLastTeam] = useLastTeam();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen(!open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const go = (to: string) => {
    setOpen(false);
    void navigate(to);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Jump to"
      description="Search pages and teams"
    >
      <Command>
        <CommandInput placeholder="Jump to a page or team" />
        <CommandList>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Pages">
            {navFor(isAdmin)
              .flatMap((group) => group.items)
              .map((item) => (
                <CommandItem key={item.path} onSelect={() => go(item.path)}>
                  <item.icon />
                  {item.label}
                </CommandItem>
              ))}
          </CommandGroup>
          {teams.length > 0 && (
            <CommandGroup heading="Teams">
              {teams.map((team) => (
                <CommandItem
                  key={team.id}
                  value={team.id}
                  keywords={[team.name]}
                  onSelect={() => {
                    setLastTeam(team.id);
                    go(`/teams?team=${team.id}`);
                  }}
                >
                  {team.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
