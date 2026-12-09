import { describe, expect, it } from "vitest";

import { firstSentence } from "./firstSentence";

describe("firstSentence", () => {
  it("cuts at the first full stop followed by a space", () => {
    expect(firstSentence("Runs 10,000 simulations. Each day draws 1.5 items.")).toBe(
      "Runs 10,000 simulations.",
    );
  });

  it("does not cut inside a number", () => {
    expect(firstSentence("About 1.5 items per day.")).toBe("About 1.5 items per day.");
  });

  it("returns text with no sentence end whole", () => {
    expect(firstSentence("no full stop")).toBe("no full stop");
  });
});
