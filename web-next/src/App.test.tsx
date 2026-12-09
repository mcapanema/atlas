import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "@/App";
import { authFixture, jsonResponse } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { ThemeProvider } from "@/theme/ThemeProvider";

afterEach(() => {
  vi.restoreAllMocks();
});

function session(body: unknown, status = 200) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(body, status));
}

describe("App", () => {
  it("renders the app shell with the page when signed in", async () => {
    session(authFixture());
    renderWithClient(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
      "/projects",
    );

    expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
    expect(screen.getByRole("main")).not.toHaveAttribute("aria-busy");
    expect(screen.getByRole("link", { name: "Atlas home" })).toBeInTheDocument();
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

  it("holds a busy, empty main while the session loads, never a blank page", () => {
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
    const { container } = renderWithClient(<App />);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("[data-slot='skeleton']")).not.toBeNull();
    expect(within(main).getByText("Loading Atlas")).toHaveClass("sr-only");
  });

  it("offers Try again when Atlas cannot be reached, and asks for the session again", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ detail: "down" }, 500))
      .mockResolvedValue(jsonResponse({ setup_required: false, user: null }));
    renderWithClient(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  });
});
