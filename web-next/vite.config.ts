/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/next/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: {
    port: 5174,
    proxy: {
      "/api": "http://localhost:8000",
      "/health": "http://localhost:8000",
      "/mcp": "http://localhost:8000",
    },
  },
  test: {
    // Pin the zone so timestamp assertions don't depend on the machine.
    env: { TZ: "UTC" },
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      // text for the terminal, html for humans, cobertura for diff-cover.
      reporter: ["text", "html", "cobertura"],
      include: ["src/**"],
      // main.tsx is bootstrap-only; test helpers aren't product code;
      // components/ui is shadcn CLI output (vendor code, linted by its own contract).
      exclude: ["src/components/ui/**", "src/test/**", "src/**/*.test.*", "src/main.tsx"],
      thresholds: {
        lines: 97,
        statements: 97,
        branches: 91,
        functions: 96,
      },
    },
  },
});
