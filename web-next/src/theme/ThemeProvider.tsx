import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { readStored, writeStored } from "@/lib/safeStorage";

type Mode = "light" | "dark";
type ThemeValue = { mode: Mode; toggle: () => void };

const STORAGE_KEY = "atlas-theme";
const ThemeContext = createContext<ThemeValue | null>(null);

function initialMode(): Mode {
  const stored = readStored(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(initialMode);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", mode === "dark");
  }, [mode]);

  const value = useMemo<ThemeValue>(
    () => ({
      mode,
      toggle: () => {
        const next: Mode = mode === "dark" ? "light" : "dark";
        writeStored(STORAGE_KEY, next);
        setMode(next);
      },
    }),
    [mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook and provider belong together; Fast Refresh only reloads this file
export function useThemeMode(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useThemeMode must be used inside ThemeProvider");
  return value;
}
