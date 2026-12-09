import type { UseQueryResult } from "@tanstack/react-query";

import type { Forecast } from "@/api/forecasts";
import { useAgingWip } from "@/api/metrics";
import type { MetricsFilters, MetricsScope } from "@/api/metrics";
import { AgingWorkSection } from "@/components/team/AgingWorkSection";
import { ChartGroup } from "@/components/team/ChartCard";
import { ForecastSection } from "@/components/team/ForecastSection";
import { QuerySection } from "@/components/team/QuerySection";
import type { NetPace } from "@/lib/meaning";
import { itemFilters } from "@/lib/metricsFilters";

/**
 * What to act on today: the items in progress and the completion forecast. Neither
 * follows the page's period (item filters only).
 */
export function TeamRiskSections({
  scope,
  view,
  order,
  forecast,
  netNote,
  netPace,
  clears,
  ranged,
}: {
  /** Net-pace month beside the forecast's P85 date, when worth saying. */
  netPace?: NetPace | null;
  /** A custom range is selected: say these cards ignore it. */
  ranged: boolean;
  /** False when the backlog isn't shrinking at this pace. */
  clears?: boolean | null;
  /** Net-pace sentence for the forecast card, when worth saying. */
  netNote?: string | null;
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The team's workflow order, for badging states by kind. */
  order: string[];
  /** The page's one forecast query, shared with the system diagram. */
  forecast: UseQueryResult<Forecast>;
}) {
  const items = itemFilters(view);
  const aging = useAgingWip(scope, items);
  return (
    <ChartGroup
      title="Right now"
      id="now"
      description={ranged ? "As of today, not the selected range." : undefined}
    >
      <QuerySection title="In progress now" query={aging}>
        {(a) => (a.items.length > 0 ? <AgingWorkSection data={a} order={order} /> : null)}
      </QuerySection>
      <ForecastSection
        scope={scope}
        filters={items}
        forecast={forecast}
        netNote={netNote}
        netPace={netPace}
        clears={clears}
        ranged={ranged}
      />
    </ChartGroup>
  );
}
