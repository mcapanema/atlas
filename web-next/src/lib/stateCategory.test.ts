import { describe, expect, it } from "vitest";

import { stateCategory } from "./stateCategory";

const states = [
  "Backlog",
  "Todo",
  "Spec",
  "In Progress",
  "In Review",
  "Done",
  "Canceled",
  "Duplicate",
];

describe("stateCategory", () => {
  it("maps Done, Canceled, Duplicate and Backlog distinctly", () => {
    expect(stateCategory("Done", states)).toBe("done");
    expect(stateCategory("Canceled", states)).toBe("canceled");
    expect(stateCategory("Duplicate", states)).toBe("canceled");
    expect(stateCategory("Backlog", states)).toBe("todo");
  });

  it("reads started states by name", () => {
    expect(stateCategory("In Review", states)).toBe("started");
    expect(stateCategory("Cancelled", [])).toBe("canceled");
  });

  it("places an unnamed state by its position before the first started state", () => {
    expect(stateCategory("Spec", states)).toBe("todo");
    expect(stateCategory("QA hold", states)).toBe("started");
    expect(stateCategory("Spec", ["In Progress", "Spec"])).toBe("started");
  });
});
