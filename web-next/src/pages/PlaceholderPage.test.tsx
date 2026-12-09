import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PlaceholderPage } from "@/pages/PlaceholderPage";
import { renderWithClient } from "@/test/render";

describe("PlaceholderPage", () => {
  it("names the page and links to its classic version", () => {
    renderWithClient(<PlaceholderPage />, "/work-items?state=done");

    expect(screen.getByRole("heading", { name: "Work Items" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /classic/i })).toHaveAttribute(
      "href",
      "/work-items?state=done",
    );
  });

  it("says so for an unknown address", () => {
    renderWithClient(<PlaceholderPage />, "/nope");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
