import type { AuthStatus, CurrentUser } from "@/api/auth";

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

export function authFixture(overrides: Partial<CurrentUser> = {}): AuthStatus {
  return {
    setup_required: false,
    user: {
      id: "55555555-5555-5555-5555-555555555555",
      email: "admin@atlas.local",
      name: "Admin",
      is_admin: true,
      created_at: "2026-10-31T00:00:00Z",
      ...overrides,
    },
  };
}
