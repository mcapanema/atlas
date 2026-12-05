import { Moon, Sun } from "lucide-react";

import { SidebarMenuButton } from "@/components/ui/sidebar";
import { useThemeMode } from "@/theme/ThemeProvider";

export function ThemeToggle() {
  const { mode, toggle } = useThemeMode();
  const dark = mode === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <SidebarMenuButton aria-label={label} tooltip={label} onClick={toggle}>
      {dark ? <Sun /> : <Moon />}
      <span>{dark ? "Light mode" : "Dark mode"}</span>
    </SidebarMenuButton>
  );
}
