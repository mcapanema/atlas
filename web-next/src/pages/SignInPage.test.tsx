import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { authFixture, jsonResponse, requestUrl } from "../test/fixtures";
import { renderWithClient } from "../test/render";
import { SignInPage } from "./SignInPage";

afterEach(() => {
  vi.restoreAllMocks();
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("SignInPage", () => {
  it("email field is an email input", () => {
    renderWithClient(<SignInPage setupRequired={false} />);
    const email = screen.getByLabelText("Email");
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(document.title).toBe("Atlas — Sign in");
  });

  it("shows the admin-reset hint", () => {
    renderWithClient(<SignInPage setupRequired={false} />);
    expect(screen.getByText("Forgot your password? Ask an admin to reset it.")).toBeInTheDocument();
  });

  it("submits credentials and refetches session", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) =>
        Promise.resolve(
          requestUrl(input) === "/api/auth/sign-in"
            ? jsonResponse(authFixture().user)
            : jsonResponse(authFixture()),
        ),
      );
    renderWithClient(<SignInPage setupRequired={false} />);

    fill("Email", " ana@acme.com ");
    fill("Password", "correct-horse-battery");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(requestUrl(spy.mock.calls[0][0])).toBe("/api/auth/sign-in");
    expect(spy.mock.calls[0][1]?.method).toBe("POST");
    expect(spy.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ email: "ana@acme.com", password: "correct-horse-battery" }),
    );
  });

  it("shows the server's reason when sign-in fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ detail: "Wrong email or password" }, 401),
    );
    renderWithClient(<SignInPage setupRequired={false} />);

    fill("Email", "ana@acme.com");
    fill("Password", "nope");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password");
  });

  it("sends first-run setup to the classic UI instead of a second form", () => {
    renderWithClient(<SignInPage setupRequired />);
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /classic/i })).toHaveAttribute("href", "/");
  });

  it("marks both fields invalid and tied to the error after a failed sign-in", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ detail: "Wrong email or password" }, 401),
    );
    renderWithClient(<SignInPage setupRequired={false} />);
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");

    fill("Email", "ana@acme.com");
    fill("Password", "nope");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    for (const label of ["Email", "Password"]) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAttribute("aria-describedby", alert.id);
    }
    expect(alert.id).not.toBe("");
  });
});
