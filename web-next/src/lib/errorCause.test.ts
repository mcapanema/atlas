import { describe, expect, it } from "vitest";

import { ApiError } from "@/api/client";
import { errorCause } from "./errorCause";

describe("errorCause", () => {
  it("names a server error", () => {
    expect(errorCause(new ApiError("boom", 503))).toBe("Server error.");
  });
  it("names an unreachable server", () => {
    expect(errorCause(new TypeError("net"))).toBe("Can't reach Atlas.");
  });
  it("says nothing for a client error", () => {
    expect(errorCause(new ApiError("nope", 404))).toBe("");
  });
  it("says nothing for an unknown error", () => {
    expect(errorCause(new Error("x"))).toBe("");
  });
});
