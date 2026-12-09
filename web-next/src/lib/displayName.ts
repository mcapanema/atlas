import type { CurrentUser } from "@/api/auth";

// ponytail: an account made without a name gets a generated token as its
// display name (F27). A single unspaced token of 12+ characters containing a
// digit is treated as generated; a real one-word name that long with a digit
// would show its email instead. Upgrade: a server-side flag.
function looksGenerated(name: string): boolean {
  return /^\S{12,}$/.test(name) && /\d/.test(name);
}

export function displayName(user: Pick<CurrentUser, "name" | "email">): string {
  return looksGenerated(user.name) ? user.email.split("@")[0] : user.name;
}
