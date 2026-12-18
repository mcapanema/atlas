import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FigureValue } from "./FigureValue";

describe("FigureValue", () => {
  it("sets the unit after a number in the text face, so it does not read as code", () => {
    render(
      <p>
        <FigureValue text="26 a week" />
      </p>,
    );
    const unit = screen.getByText("a week");
    expect(unit).toHaveClass("font-sans");
    expect(unit.parentElement).toHaveTextContent("26 a week");
  });

  it("splits a signed decimal and a slash unit too", () => {
    render(
      <p>
        <FigureValue text="−2.0 / week" />
      </p>,
    );
    expect(screen.getByText("/ week")).toHaveClass("font-sans");
  });

  it("sets a duration's unit letters in the text face, at the figure's size", () => {
    const { container } = render(
      <p>
        <FigureValue text="2d 23h" />
      </p>,
    );
    const letters = [...container.querySelectorAll("span")].map((s) => s.textContent);
    expect(letters).toEqual(["d ", "h"]);
    for (const s of container.querySelectorAll("span")) {
      expect(s).toHaveClass("font-sans");
      expect(s).not.toHaveClass("text-muted-foreground");
    }
    expect(container).toHaveTextContent("2d 23h");
  });

  it("sets a date's month in the text face, digits kept in the figure face", () => {
    const { container } = render(
      <p>
        <FigureValue text="17 Dec 2026" />
      </p>,
    );
    expect(screen.getByText("Dec")).toHaveClass("font-sans");
    expect(container).toHaveTextContent("17 Dec 2026");
    expect(container.querySelectorAll("span")).toHaveLength(1);
  });

  it("leaves a figure with no trailing words as it is", () => {
    const { container } = render(
      <p>
        <FigureValue text="36%" />
      </p>,
    );
    expect(container.querySelector("span")).toBeNull();
    expect(container).toHaveTextContent("36%");
  });
});
