import { displayName } from "@/lib/displayName";

describe("displayName", () => {
  it("keeps a real name", () => {
    expect(displayName({ name: "Admin", email: "admin@atlas.local" })).toBe("Admin");
    expect(displayName({ name: "Murilo Capanema", email: "m@x.com" })).toBe("Murilo Capanema");
  });

  it("falls back to the email local part for a generated token", () => {
    expect(displayName({ name: "brh4VYB-zdkycm7ymx", email: "murilo@x.com" })).toBe("murilo");
  });
});
