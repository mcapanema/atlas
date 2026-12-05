import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "@/App";
import { authFixture, jsonResponse } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";

afterEach(() => {
  vi.restoreAllMocks();
});

function session(body: unknown, status = 200) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(body, status));
}

describe("App", () => {
  it("renders the Atlas shell landmark when signed in", async () => {
    session(authFixture());
    renderWithClient(<App />);

    expect(await screen.findByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Atlas" })).toBeInTheDocument();
  });

  it("shows the sign-in page when signed out", async () => {
    session({ setup_required: false, user: null });
    renderWithClient(<App />);

    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  });

  it("points first-run setup at the classic UI", async () => {
    session({ setup_required: true, user: null });
    renderWithClient(<App />);

    expect(await screen.findByRole("link", { name: /classic/i })).toBeInTheDocument();
  });

  it("says so when Atlas cannot be reached", async () => {
    session({ detail: "down" }, 500);
    renderWithClient(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach Atlas");
  });
});
