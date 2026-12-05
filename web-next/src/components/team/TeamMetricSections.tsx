import { useDora, useFlowMetrics, useStateTimes } from "@/api/metrics";
import type { DeliveryHealth, MetricsFilters, MetricsScope } from "@/api/metrics";
import type { UseQueryResult } from "@tanstack/react-query";

import { DoraSection } from "@/components/team/DoraSection";
import { FlowFigures } from "@/components/team/FlowFigures";
import { HealthStrip } from "@/components/team/HealthStrip";
import { QuerySection } from "@/components/team/QuerySection";
import { isRanged, windowLabel } from "@/lib/metricsFilters";
import { STATS_WINDOW_DAYS } from "@/lib/windows";

/** Health, delivery performance and flow figures: each on its own query and its own error. */
export function TeamMetricSections({
  scope,
  filters,
  health,
  period,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  filters: MetricsFilters;
  health: UseQueryResult<DeliveryHealth>;
  period: string | null;
}) {
  const dora = useDora(scope.teamId, filters);
  const metrics = useFlowMetrics(scope, filters);
  const stateTimes = useStateTimes(scope, filters);
  const windowText = windowLabel(filters, STATS_WINDOW_DAYS);
  return (
    <>
      <QuerySection title="Delivery health" query={health}>
        {(h) => <HealthStrip health={h} period={period} />}
      </QuerySection>
      <QuerySection title="Delivery performance" query={dora}>
        {(d) => <DoraSection data={d} window={windowText} />}
      </QuerySection>
      <QuerySection title="Flow figures" query={metrics}>
        {(m) => (
          <QuerySection title="Flow figures" query={stateTimes}>
            {(st) => (
              <FlowFigures
                metrics={m}
                stateTimes={st}
                windowText={windowText}
                ranged={isRanged(filters)}
              />
            )}
          </QuerySection>
        )}
      </QuerySection>
    </>
  );
}
