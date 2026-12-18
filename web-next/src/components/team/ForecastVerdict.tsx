import { formatDay } from "@/lib/dates";
import { WONT_CLEAR, type NetPace } from "@/lib/meaning";

const WONT_CLEAR_RANGED = "Won't clear at the selected range's pace";

function WontClear({ ranged }: { ranged?: boolean }) {
  return (
    <p className="text-sm font-medium">
      {ranged ? WONT_CLEAR_RANGED : WONT_CLEAR}. The dates below assume nothing new arrives.
    </p>
  );
}

/**
 * One answer before the two dates: the net pace shows only when arrivals make the
 * no-new-work P85 a stretch, so that is when the card says which date to plan on.
 */
function PlanOn({ pace, p85 }: { pace: NetPace; p85: string }) {
  return (
    <p className="text-sm font-medium">
      Work keeps arriving, so plan on {pace.date}. The P85 date, {formatDay(p85)}, holds only if
      nothing new arrives.
    </p>
  );
}

/** The sentences above the forecast's dates: a backlog that won't clear, then which date to plan on. */
export function ForecastVerdict({
  wontClear,
  ranged,
  pace,
  p85,
}: {
  wontClear: boolean;
  ranged?: boolean;
  pace: NetPace | null;
  p85: string;
}) {
  return (
    <>
      {wontClear ? <WontClear ranged={ranged} /> : null}
      {pace ? <PlanOn pace={pace} p85={p85} /> : null}
    </>
  );
}
