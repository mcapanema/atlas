import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HelpLabel } from "./HelpLabel";

describe("HelpLabel", () => {
  it("describes a non-focusable label without adding a tab stop", () => {
    render(<HelpLabel label="Throughput" help={["Items finished."]} focusable={false} />);
    const label = screen.getByText("Throughput");
    expect(label).not.toHaveAttribute("tabindex");
    expect(label).toHaveAccessibleDescription("Items finished.");
  });

  it("stays a tab stop by default", () => {
    render(<HelpLabel label="Throughput" help={["Items finished."]} />);
    expect(screen.getByText("Throughput")).toHaveAttribute("tabindex", "0");
  });
});
