import { displayName } from "@/lib/displayName";
import { ChevronsUpDown, KeyRound, LogOut, User } from "lucide-react";

import { useAuthStatus, useSignOut } from "@/api/auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton } from "@/components/ui/sidebar";

/** The signed-in user's menu in the sidebar footer. */
export function AccountMenu() {
  const user = useAuthStatus().data?.user;
  const signOut = useSignOut();
  if (!user) return null;
  const name = displayName(user);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<SidebarMenuButton aria-label={`Account: ${name}`} tooltip={name} />}
      >
        <User />
        <span>{name}</span>
        <ChevronsUpDown className="ml-auto" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* The password form lives in the classic UI until it is rebuilt here. */}
        <DropdownMenuItem render={<a href="/" />}>
          <KeyRound />
          Change password (classic UI)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => signOut.mutate()}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
