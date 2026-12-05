import { useCallback, useReducer } from "react";

import { readStored, writeStored } from "@/lib/safeStorage";

const KEY = "atlas-last-team";

/**
 * The team the manager last opened (F7). Read on every render so a component
 * that re-renders on navigation, like the sidebar, sees a change made elsewhere.
 */
export function useLastTeam(): [string | undefined, (id: string) => void] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const set = useCallback((id: string) => {
    writeStored(KEY, id);
    bump();
  }, []);
  return [readStored(KEY) ?? undefined, set];
}
