// Canary for the complexity ceilings CI's lint job enforces (eslint.config.js).
// If the ceilings block is deleted or its `files` glob stops matching product
// code, `eslint .` stays green and the gate vanishes silently; this fails.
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
});
