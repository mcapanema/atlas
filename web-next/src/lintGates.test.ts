// Canary for the complexity ceilings CI's lint job enforces (eslint.config.js).
// If the ceilings block is deleted or its `files` glob stops matching product
// code, `eslint .` stays green and the gate vanishes silently; this fails.
import { readFileSync } from "node:fs";
import { ESLint, type Linter } from "eslint";

// Resolved configs normalise severity "error" to 2.
async function rulesFor(filePath: string): Promise<Partial<Linter.RulesRecord>> {
  // Default cwd is web-next/, where every npm script runs vitest.
  const config = await new ESLint().calculateConfigForFile(filePath);
  return config?.rules ?? {};
}

describe("lint gates", () => {
  it("product code has the complexity gates", async () => {
    const rules = await rulesFor("src/App.tsx");

    expect(rules["complexity"]).toEqual([2, 12]);
    expect(rules["max-depth"]).toEqual([2, 4]);
    expect(rules["max-params"]).toEqual([2, 4]);
    expect(rules["max-nested-callbacks"]).toEqual([2, 3]);
    expect(rules["max-lines-per-function"]).toEqual([
      2,
      { max: 120, skipBlankLines: true, skipComments: true },
    ]);
    expect(rules["max-lines"]).toEqual([2, { max: 400, skipBlankLines: true, skipComments: true }]);
  });

  it("exempts test files", async () => {
    const rules = await rulesFor("src/App.test.tsx");

    expect(rules["complexity"]).toBeUndefined();
  });

  it("product code enforces the shadcn design-system rules", async () => {
    const rules = await rulesFor("src/App.tsx");

    for (const id of [
      "no-restyle",
      "no-raw-colors",
      "no-arbitrary-values",
      "no-inline-styles",
      "no-unknown-classes",
      "require-static-classes",
    ]) {
      const config = rules[`shadcn/${id}`] as unknown[] | undefined;
      expect(config?.[0], id).toBe(2);
    }
  });

  it("tokens define both modes", () => {
    const css = readFileSync("src/index.css", "utf8");
    const block = (selector: string) => css.split(`\n${selector} {`)[1]?.split("\n}")[0] ?? "";
    const tokens = [
      ...["background", "foreground", "card", "card-foreground", "popover"],
      ...["popover-foreground", "primary", "primary-foreground", "secondary"],
      ...["secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground"],
      ...["destructive", "border", "input", "ring", "chart-1", "chart-2", "chart-3", "chart-4"],
      ...["chart-5", "sidebar", "sidebar-foreground", "sidebar-primary"],
      ...["sidebar-primary-foreground", "sidebar-accent", "sidebar-accent-foreground"],
      ...["sidebar-border", "sidebar-ring", "accent-strong"],
      ...["status-healthy", "status-watch", "status-breach"],
    ];

    for (const selector of [":root", ".dark"]) {
      for (const token of tokens) {
        expect(block(selector), `${selector} ${token}`).toContain(`--${token}:`);
      }
    }
    for (const token of ["font-sans", "font-mono"]) {
      expect(css).toContain(`--${token}:`);
    }
  });

  it("a raw colour class is rejected", async () => {
    const [result] = await new ESLint().lintText('<div className="bg-pink-500" />', {
      filePath: "src/App.tsx",
    });

    expect(result?.messages.map((m) => m.ruleId)).toContain("shadcn/no-raw-colors");
  });
});
