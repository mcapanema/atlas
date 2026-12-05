import js from "@eslint/js";
import { plugin as shadcn } from "@shadcn/lint";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  { ignores: ["dist", "coverage"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite(),
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        // vite.config.ts sits outside tsconfig.json's `src` include.
        projectService: { allowDefaultProject: ["vite.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Complexity gates for product code. A violation means "split it" —
    // extract a subcomponent, hook, or pure helper in src/lib/ — not
    // "disable the rule". Tests are exempt: a describe() block is long by
    // design and flat test bodies don't benefit from extraction.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/components/ui/**"],
    rules: {
      complexity: ["error", 12],
      "max-depth": ["error", 4],
      "max-params": ["error", 4],
      "max-nested-callbacks": ["error", 3],
      "max-lines-per-function": ["error", { max: 120, skipBlankLines: true, skipComments: true }],
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // Design-system rules: product code composes src/components/ui and the
    // tokens in src/index.css; it never restyles. Fix by adding a variant in
    // the ui/ file, not by disabling a rule.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    plugins: { shadcn },
    rules: {
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout"],
          contracts: [
            { pattern: "^Button$", allow: ["w-full", "mt-*", "mb-*"] },
            { pattern: "^CardTitle$", allow: ["layout", "typography"], deny: ["font-*"] },
            { pattern: "^CardContent$", allow: ["layout", "spacing"] },
          ],
        },
      ],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-inline-styles": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/require-static-classes": "error",
    },
  },
  {
    // shadcn CLI output exports variant helpers next to components.
    files: ["src/components/ui/**"],
    // (and a hook that sets state in an effect, which the vendor file does).
    rules: {
      "react-refresh/only-export-components": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    // Vendor output of `shadcn add chart`: recharts' tooltip payloads are loosely typed
    // (any), which the type-aware rules reject. The file is regenerated, not edited.
    files: ["src/components/ui/chart.tsx"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
    },
  },
  {
    // fetch mocks are idiomatically `async (input) => jsonResponse(...)`.
    files: ["src/**/*.test.{ts,tsx}", "src/test/**"],
    rules: { "@typescript-eslint/require-await": "off" },
  },
]);
