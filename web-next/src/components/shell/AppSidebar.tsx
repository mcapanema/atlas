import { NavLink, useMatch } from "react-router-dom";

import { useAuthStatus } from "@/api/auth";
import { AccountMenu } from "@/components/shell/AccountMenu";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { useLastTeam } from "@/lib/lastTeam";
import { navFor, type NavItem } from "@/lib/nav";

function NavEntry({ item, lastTeam }: { item: NavItem; lastTeam: string | undefined }) {
  // Teams reopens the team the manager was last on (F7).
  const to = item.path === "/teams" && lastTeam ? `/teams?team=${lastTeam}` : item.path;
  const end = item.path === "/";
  // NavLink sets aria-current itself; the match drives the button's styling.
  const active = useMatch({ path: item.path, end }) !== null;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={item.label}
        render={<NavLink to={to} end={end} />}
      >
        <item.icon />
        <span>{item.label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const isAdmin = useAuthStatus().data?.user?.is_admin === true;
  const [lastTeam] = useLastTeam();
  return (
    <Sidebar>
      <SidebarHeader>
        <NavLink to="/" aria-label="Atlas home" className="px-2 text-lg font-semibold">
          Atlas
        </NavLink>
      </SidebarHeader>
      <SidebarContent>
        {navFor(isAdmin).map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => (
                <NavEntry key={item.path} item={item} lastTeam={lastTeam} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <AccountMenu />
          </SidebarMenuItem>
          <SidebarMenuItem>
            <ThemeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
