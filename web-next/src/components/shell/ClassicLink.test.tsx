import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ClassicLink } from "@/components/shell/ClassicLink";
import { classicHref } from "@/lib/nav";
import { renderWithClient } from "@/test/render";

describe("ClassicLink", () => {
  it("builds the classic URL by stripping /next", () => {
    expect(classicHref("/next/teams", "?team=a")).toBe("/teams?team=a");
  });

  it("links to the classic page for the current location", () => {
    renderWithClient(<ClassicLink />, "/teams?team=a");

    expect(screen.getByRole("link", { name: /classic/i })).toHaveAttribute("href", "/teams?team=a");
  });
});
