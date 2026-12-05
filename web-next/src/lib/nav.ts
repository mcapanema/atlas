import {
  Building2,
  CalendarClock,
  Cable,
  FolderKanban,
  Gauge,
  KeyRound,
  Lightbulb,
  ListChecks,
  SlidersHorizontal,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// Same groups, labels and paths as the classic AppLayout.
export const NAV: NavGroup[] = [
  { label: "Overview", items: [{ label: "Executive", path: "/", icon: Gauge }] },
  {
    label: "Delivery",
    items: [
      { label: "Teams", path: "/teams", icon: Users },
      { label: "Projects", path: "/projects", icon: FolderKanban },
      { label: "Work Items", path: "/work-items", icon: ListChecks },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Advisor", path: "/advisor", icon: Lightbulb },
      { label: "Meetings", path: "/meetings", icon: CalendarClock },
    ],
  },
  {
    label: "Setup",
    items: [
      { label: "Organizations", path: "/organizations", icon: Building2 },
      { label: "Connectors", path: "/connectors", icon: Cable },
      { label: "Metric rules", path: "/metric-rules", icon: SlidersHorizontal },
      { label: "AI access", path: "/ai-access", icon: KeyRound },
      { label: "Users", path: "/users", icon: UserCog, adminOnly: true },
    ],
  },
];

/** Groups with the admin-only items removed for everyone else. */
export function navFor(isAdmin: boolean): NavGroup[] {
  return NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => isAdmin || !item.adminOnly),
  }));
}

// First route segment → page name, for the tab title ("Teams · Atlas").
export const TITLES: Record<string, string> = Object.fromEntries(
  NAV.flatMap((group) => group.items).map((item) => [item.path.slice(1), item.label]),
);

/** The classic UI's URL for a /next location (the router already strips the basename). */
export function classicHref(pathname: string, search: string): string {
  return `${pathname.replace(/^\/next(?=\/|$)/, "") || "/"}${search}`;
}
