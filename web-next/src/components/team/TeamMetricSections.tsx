import { useDora, useFlowMetrics, useStateTimes } from "@/api/metrics";
import type { DeliveryHealth, MetricsFilters, MetricsScope } from "@/api/metrics";
import type { UseQueryResult } from "@tanstack/react-query";

import { DoraSection } from "@/components/team/DoraSection";
import { FlowFigures } from "@/components/team/FlowFigures";
import { HealthStrip } from "@/components/team/HealthStrip";
import { QuerySection } from "@/components/team/QuerySection";
import { isRanged, windowLabel, windowPhrase } from "@/lib/metricsFilters";

/** Health, delivery performance and flow figures: each on its own query and its own error. */
export function TeamMetricSections({
  scope,
  view,
  health,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  health: UseQueryResult<DeliveryHealth>;
}) {
  const dora = useDora(scope.teamId, view);
  const metrics = useFlowMetrics(scope, view);
  const stateTimes = useStateTimes(scope, view);
  const windowText = windowLabel(view);
  const phrase = windowPhrase(view);
  return (
    <>
      <QuerySection title="Delivery health" query={health}>
        {(h) => <HealthStrip health={h} />}
      </QuerySection>
      <QuerySection title="Delivery performance" query={dora}>
        {(d) => <DoraSection data={d} window={windowText} phrase={phrase} />}
      </QuerySection>
      <QuerySection title="Flow figures" query={metrics}>
        {(m) => (
          <QuerySection title="Flow figures" query={stateTimes}>
            {(st) => (
              <FlowFigures
                metrics={m}
                stateTimes={st}
                windowText={windowText}
                phrase={phrase}
                ranged={isRanged(view)}
              />
            )}
          </QuerySection>
        )}
      </QuerySection>
    </>
  );
}
