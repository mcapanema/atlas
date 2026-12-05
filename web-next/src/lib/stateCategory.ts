export type StateCategory = "todo" | "started" | "done" | "canceled";

const DONE = /^(done|completed?|closed|released|shipped|resolved)$/i;
const CANCELED = /^(cancell?ed|duplicate|won'?t do|rejected|obsolete)$/i;
const TODO = /^(backlog|triage|to ?do|icebox|open|new|planned|ready)$/i;
const STARTED = /(progress|doing|review|develop|test|qa|verif|deploy|started|active|blocked)/i;

function byName(state: string): StateCategory | null {
  if (DONE.test(state)) return "done";
  if (CANCELED.test(state)) return "canceled";
  if (TODO.test(state)) return "todo";
  if (STARTED.test(state)) return "started";
  return null;
}

/**
 * Which kind of state this is. The API sends names only (in workflow order),
 * so the name decides; an unnamed state that sits before the workflow's first
 * recognisable started state is still waiting to start.
 */
export function stateCategory(state: string, states: string[]): StateCategory {
  const named = byName(state);
  if (named) return named;
  const first = states.findIndex((s) => byName(s) === "started");
  const at = states.indexOf(state);
  return first >= 0 && at >= 0 && at < first ? "todo" : "started";
}
