import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { InfoButton } from "./InfoButton";

const HELP = ["First definition.", "Second definition."];

describe("InfoButton", () => {
  it("opens on click and shows each paragraph", async () => {
    render(<InfoButton label="Lead time" help={HELP} />);
    expect(screen.queryByText("First definition.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "About Lead time" }));
    expect(screen.getByText("First definition.")).toBeVisible();
    expect(screen.getByText("Second definition.")).toBeVisible();
  });

  it("names the popover after its label", async () => {
    render(<InfoButton label="Lead time" help={HELP} />);
    await userEvent.click(screen.getByRole("button", { name: "About Lead time" }));
    expect(screen.getByRole("dialog", { name: "Lead time" })).toHaveTextContent(
      "First definition.",
    );
  });

  it("keyboard: Enter opens, Escape closes, focus returns", async () => {
    const user = userEvent.setup();
    render(<InfoButton label="Lead time" help={HELP} />);
    await user.tab();
    const button = screen.getByRole("button", { name: "About Lead time" });
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("First definition.")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("First definition.")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
