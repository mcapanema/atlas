import { classicHref, navFor, TITLES } from "@/lib/nav";

describe("nav", () => {
  it("maps a /next location to the classic URL", () => {
    expect(classicHref("/next/teams", "?team=a")).toBe("/teams?team=a");
    expect(classicHref("/teams", "?team=a")).toBe("/teams?team=a");
    expect(classicHref("/next", "")).toBe("/");
  });

  it("hides Users from a member", () => {
    const labels = (admin: boolean) => navFor(admin).flatMap((g) => g.items.map((i) => i.label));
    expect(labels(true)).toContain("Users");
    expect(labels(false)).not.toContain("Users");
  });

  it("titles every page by its first segment", () => {
    expect(TITLES["work-items"]).toBe("Work Items");
    expect(TITLES[""]).toBe("Executive");
  });
});
