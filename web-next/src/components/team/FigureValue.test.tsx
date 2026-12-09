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
