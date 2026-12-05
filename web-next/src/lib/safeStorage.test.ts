import { readStored, writeStored } from "@/lib/safeStorage";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("safeStorage", () => {
  it("round-trips a value", () => {
    writeStored("k", "v");
    expect(readStored("k")).toBe("v");
  });

  it("does not throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(() => writeStored("k", "v")).not.toThrow();
    expect(readStored("k")).toBeNull();
  });
});
