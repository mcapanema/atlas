import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

describe("buttonVariants", () => {
  it("buttons are 44px tall only below sm", () => {
    expect(buttonVariants()).toContain("max-sm:min-h-11");
    expect(buttonVariants()).toContain("h-8");
    for (const size of ["icon", "icon-xs", "icon-sm", "icon-lg"] as const) {
      expect(buttonVariants({ size })).toContain("max-sm:min-w-11");
    }
  });
});
