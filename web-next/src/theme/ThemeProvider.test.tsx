import { act, render, screen } from "@testing-library/react";
import { ThemeProvider, useThemeMode } from "@/theme/ThemeProvider";

function Probe() {
  const { mode, toggle } = useThemeMode();
  return (
    <button type="button" onClick={toggle}>
      {mode}
    </button>
  );
}

function stubScheme(dark: boolean) {
  window.matchMedia = ((query: string) => ({ matches: dark, media: query })) as never;
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("defaults to the system scheme", () => {
    stubScheme(true);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByRole("button")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("still works when storage is blocked", () => {
    stubScheme(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    act(() => screen.getByRole("button").click());

    expect(screen.getByRole("button")).toHaveTextContent("dark");
    vi.restoreAllMocks();
  });

  it("throws when used outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<Probe />)).toThrow("inside ThemeProvider");
  });

  it("prefers the stored mode over the system scheme", () => {
    stubScheme(true);
    window.localStorage.setItem("atlas-theme", "light");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByRole("button")).toHaveTextContent("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("toggle persists to localStorage and sets the dark class", () => {
    stubScheme(false);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    act(() => screen.getByRole("button").click());

    expect(screen.getByRole("button")).toHaveTextContent("dark");
    expect(window.localStorage.getItem("atlas-theme")).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");

    act(() => screen.getByRole("button").click());

    expect(window.localStorage.getItem("atlas-theme")).toBe("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
