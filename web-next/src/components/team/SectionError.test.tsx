import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SectionError } from "./SectionError";

describe("SectionError", () => {
  it("names the section and retries it", () => {
    const onRetry = vi.fn();
    render(<SectionError title="Bug metrics" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Bug metrics couldn't load");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
