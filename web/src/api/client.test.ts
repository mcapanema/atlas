import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "./client";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("apiFetch", () => {
  it("returns undefined for 204 No Content", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

    await expect(apiFetch("/api/auth/sign-out", { method: "POST" })).resolves.toBeUndefined();
  });

  it("merges caller headers with the JSON content type", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
      );

    await apiFetch("/api/things", { headers: { "X-Custom": "1" } });

    const sent = new Headers(spy.mock.calls[0][1]?.headers);
    expect(sent.get("Content-Type")).toBe("application/json");
    expect(sent.get("X-Custom")).toBe("1");
  });

  it("does not override a caller-supplied Content-Type", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }),
      );

    await apiFetch("/api/things", { headers: { "Content-Type": "text/plain" } });

    const sent = new Headers(spy.mock.calls[0][1]?.headers);
    expect(sent.get("Content-Type")).toBe("text/plain");
  });

  it("surfaces the FastAPI detail field from error responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Team not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(apiFetch("/api/things")).rejects.toThrow("Team not found");
  });

  it("falls back to the status code when the error body is not JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("boom", { status: 502 }));

    await expect(apiFetch("/api/things")).rejects.toThrow("Request failed: 502");
  });

  it("joins an array detail as '<field>: <msg>' items", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [
            { loc: ["body", "healthy_min"], msg: "must be at most 100" },
            { loc: ["body", "weight_flow"], msg: "must be at least 0" },
            { msg: "no location" },
          ],
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiFetch("/api/things")).rejects.toThrow(
      "healthy_min: must be at most 100; weight_flow: must be at least 0; no location",
    );
  });

  it("drops Pydantic's 'Value error, ' prefix from a validator message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [
            { loc: ["body", "site"], msg: "Value error, must be a <name>.atlassian.net host" },
          ],
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiFetch("/api/things")).rejects.toThrow(
      "site: must be a <name>.atlassian.net host",
    );
  });

  it("names a nested field by its full path, so a team's error says which team", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [
            {
              loc: ["body", "teams", 1, "overrides", "reopen_completion"],
              msg: "Input should be 'last' or 'first'",
            },
          ],
        }),
        { status: 422, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(apiFetch("/api/things")).rejects.toThrow(
      "teams[1].overrides.reopen_completion: Input should be 'last' or 'first'",
    );
  });

  it("falls back to the status code when detail is neither a string nor a list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: { nested: true } }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(apiFetch("/api/things")).rejects.toThrow("Request failed: 422");
  });
});
