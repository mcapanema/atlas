import { Badge } from "@/components/ui/badge";
import { stateCategory } from "@/lib/stateCategory";

/** A workflow state as its name, badged by kind (F5). `order` is the team's workflow order. */
export function StateBadge({ state, order }: { state: string; order: string[] }) {
  return <Badge variant={stateCategory(state, order)}>{state}</Badge>;
}
