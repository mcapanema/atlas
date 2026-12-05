import { act, renderHook } from "@testing-library/react";

import { useLastTeam } from "@/lib/lastTeam";

beforeEach(() => {
  window.localStorage.clear();
});

describe("useLastTeam", () => {
  it("round-trips through localStorage", () => {
    const { result } = renderHook(() => useLastTeam());
    expect(result.current[0]).toBeUndefined();

    act(() => result.current[1]("team-a"));

    expect(result.current[0]).toBe("team-a");
    expect(window.localStorage.getItem("atlas-last-team")).toBe("team-a");
    expect(renderHook(() => useLastTeam()).result.current[0]).toBe("team-a");
  });
});
