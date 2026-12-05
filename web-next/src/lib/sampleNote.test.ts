import { describe, expect, it } from "vitest";

import { sampleNoteText, showsFloorNote } from "./sampleNote";

describe("sampleNote", () => {
  it("notes a sample above zero and below the floor", () => {
    expect(showsFloorNote(0, 5)).toBe(false);
    expect(showsFloorNote(3, 5)).toBe(true);
    expect(showsFloorNote(5, 5)).toBe(false);
  });

  it("words the note", () => {
    expect(sampleNoteText(3, 5, "fixed bugs")).toBe("Too few fixed bugs (3 of 5)");
  });
});
