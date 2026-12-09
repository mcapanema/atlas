import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import { SectionError } from "./SectionError";

describe("SectionError", () => {
  it("names the section and retries it", () => {
    const onRetry = vi.fn();
    render(<SectionError title="Bug metrics" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Bug metrics couldn't load");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  describe("cause", () => {
    const cause = (error: unknown) => {
      render(<SectionError title="Bugs" onRetry={() => {}} error={error} />);
      return screen.getByRole("alert");
    };

    it("says a server error", () => {
      expect(cause(new ApiError("boom", 500))).toHaveTextContent(
        "Server error. The rest of the page is unaffected.",
      );
    });

    it("says when Atlas can't be reached", () => {
      expect(cause(new TypeError("Failed to fetch"))).toHaveTextContent(
        "Can't reach Atlas. The rest of the page is unaffected.",
      );
    });

    it("says nothing about the rest of the page when the page itself failed", () => {
      render(<SectionError title="Teams" scope="page" onRetry={() => {}} />);
      expect(screen.getByRole("alert")).not.toHaveTextContent(
        "The rest of the page is unaffected.",
      );
    });

    it("gives no cause otherwise", () => {
      const alert = cause(new Error("x"));
      expect(alert).not.toHaveTextContent(/Server error|Can't reach/);
      expect(alert).toHaveTextContent("The rest of the page is unaffected.");
    });
  });
});
