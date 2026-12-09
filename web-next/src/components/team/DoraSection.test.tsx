import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { doraFixture } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { DoraSection } from "./DoraSection";

describe("DoraSection", () => {
  it("heading sits outside the card when repositories are mapped", () => {
    renderWithClient(<DoraSection data={doraFixture} window="30d" phrase="in the last 30 days" />);
    const h = screen.getByRole("heading", { level: 2, name: "DORA" });
    expect(h.closest('[data-slot="card"]')).toBeNull();
    expect(document.querySelector('[data-slot="card"]')).not.toBeNull();
  });

  it("heading sits outside any card with no repositories, and the link has the link look", () => {
    renderWithClient(
      <DoraSection
        data={{ ...doraFixture, codebases: 0 }}
        window="30d"
        phrase="in the last 30 days"
      />,
    );
    const h = screen.getByRole("heading", { level: 2, name: "DORA" });
    expect(h.closest('[data-slot="card"]')).toBeNull();
    expect(screen.getByRole("link", { name: /Connectors/ })).toHaveClass("link");
  });

  it("links the connectors page when no repositories are mapped", () => {
    renderWithClient(
      <DoraSection
        data={{ ...doraFixture, codebases: 0 }}
        window="30d"
        phrase="in the last 30 days"
      />,
    );
    expect(screen.getByRole("link", { name: /Connectors/ })).toHaveAttribute("href", "/connectors");
  });

  it("no-repository notice has its heading", () => {
    renderWithClient(
      <DoraSection
        data={{ ...doraFixture, codebases: 0 }}
        window="30d"
        phrase="in the last 30 days"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "DORA" })).toBeInTheDocument();
  });

  it("shrinks to a heading and one muted line, not a card, when no repositories are mapped", () => {
    renderWithClient(
      <DoraSection
        data={{ ...doraFixture, codebases: 0 }}
        window="30d"
        phrase="in the last 30 days"
      />,
    );
    expect(screen.getByRole("region", { name: "DORA" })).toHaveTextContent(
      /No repositories are mapped/,
    );
  });

  it("shows each key with its figure, band word and sample", () => {
    renderWithClient(<DoraSection data={doraFixture} window="30d" phrase="in the last 30 days" />);
    expect(screen.getByRole("heading", { level: 2, name: "DORA" })).toBeInTheDocument();
    expect(screen.getByText("30d")).toBeInTheDocument();
    expect(screen.getByText("/ week").parentElement).toHaveTextContent("1.4 / week");
    // A duration's unit letter sits in the text face, so "18h" spans two nodes.
    const figures = [...document.querySelectorAll(".figure")].map((f) => f.textContent);
    expect(figures).toEqual(["1.4 / week", "18h", "25%", "2h"]);
    expect(screen.getAllByText("High")).toHaveLength(2);
    expect(screen.getByText("Low")).toBeInTheDocument();
    expect(screen.getByText(/2 of 8 deployments failed/)).toBeInTheDocument();
    expect(screen.getByText("Too few restores (3 of 5)")).toBeInTheDocument();
  });

  it("says in one plain sentence what each key means", () => {
    renderWithClient(<DoraSection data={doraFixture} window="30d" phrase="in the last 30 days" />);
    for (const line of [
      "Successful deployments to production, per week.",
      "Typical time from a change's first commit to it being deployed.",
      "Share of deployments that failed or were followed by an incident.",
      "Typical time to recover from a failure or incident.",
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it("dashes values without a sample and names every band", () => {
    renderWithClient(
      <DoraSection
        data={{
          ...doraFixture,
          deploy_frequency_band: "elite",
          lead_time_band: "medium",
          lead_time_median_seconds: null,
          change_failure_rate: null,
          restore_median_seconds: null,
          restores: 0,
        }}
        window="30d"
        phrase="in the last 30 days"
      />,
    );
    expect(screen.getByText("Elite")).toBeInTheDocument();
    expect(screen.getByText("Medium")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(3);
  });

  it("words the deploy-frequency definition with the period's phrase", async () => {
    renderWithClient(
      <DoraSection data={doraFixture} window="30d" phrase="between 5 Nov and 5 Dec 2026" />,
    );
    // One popover for the section: each key by name, no icon per key.
    expect(screen.getAllByRole("button", { name: /^About / })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "About DORA" }));
    const help = screen.getByRole("dialog", { name: "DORA" });
    expect(help).toHaveTextContent(
      "Deploy frequency: Successful deployments to production per week between 5 Nov and 5 Dec 2026.",
    );
    expect(help).toHaveTextContent("Time to restore: Median time to recover");
  });
});
