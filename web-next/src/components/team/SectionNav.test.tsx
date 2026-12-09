import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SectionNav } from "./SectionNav";

describe("SectionNav", () => {
  it("sticks to the top with an opaque background so it stays in reach", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(nav).toHaveClass("sticky", "top-0", "z-10", "bg-background");
  });

  it("stays one row on phones (scrolls sideways) and wraps from sm up", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    const list = screen.getByRole("list");
    expect(list).toHaveClass("flex-nowrap", "overflow-x-auto", "sm:flex-wrap");
    expect(screen.getByRole("listitem")).toHaveClass("shrink-0");
    expect(screen.getByRole("link")).toHaveClass("min-h-11");
  });

  it("hides the phone scrollbar and fades the edge", () => {
    render(<SectionNav sections={[{ id: "work", label: "How work moves" }]} />);
    expect(screen.getByRole("list")).toHaveClass("max-sm:scrollbar-none", "max-sm:mask-r-from-85%");
  });
});

const SECTIONS = [
  { id: "work", label: "How work moves" },
  { id: "health", label: "Health" },
];

describe("SectionNav current section", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("marks the section in view", () => {
    let report: IntersectionObserverCallback = () => {};
    const disconnect = vi.fn();
    class FakeObserver {
      constructor(cb: IntersectionObserverCallback) {
        report = cb;
      }
      observe() {}
      disconnect = disconnect;
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    for (const { id } of SECTIONS) {
      const el = document.createElement("div");
      el.id = id;
      document.body.append(el);
    }
    const { unmount } = render(<SectionNav sections={SECTIONS} />);
    act(() =>
      report(
        [{ isIntersecting: true, target: document.getElementById("health")! }] as never,
        {} as IntersectionObserver,
      ),
    );
    const health = screen.getByRole("link", { name: "Health" });
    expect(health).toHaveAttribute("aria-current", "location");
    expect(health).toHaveClass("text-foreground");
    expect(screen.getByRole("link", { name: "How work moves" })).not.toHaveAttribute(
      "aria-current",
    );
    unmount();
    expect(disconnect).toHaveBeenCalled();
    document.getElementById("work")?.remove();
    document.getElementById("health")?.remove();
  });

  it("works without IntersectionObserver", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<SectionNav sections={SECTIONS} />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(document.querySelector("[aria-current]")).toBeNull();
  });
});
