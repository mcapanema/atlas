import { useState } from "react";

import { useDora, useFlowHistory, useFlowMetrics, useStateTimes } from "@/api/metrics";
import type { DeliveryHealth, MetricsFilters, MetricsScope } from "@/api/metrics";
import { useMetricSnapshots } from "@/api/snapshots";
import type { UseQueryResult } from "@tanstack/react-query";

import { DoraSection } from "@/components/team/DoraSection";
import { FlowFigures } from "@/components/team/FlowFigures";
import { HealthStrip } from "@/components/team/HealthStrip";
import { QuerySection } from "@/components/team/QuerySection";
import { previousPeriod, windowLabel, windowPhrase } from "@/lib/metricsFilters";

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
  // One "today" per mount, so the previous period's query key stays stable across renders.
  const [today] = useState(() => new Date());
  // Neither goes through QuerySection: loading or failing only drops deltas and sparklines.
  const previous = useFlowMetrics(scope, previousPeriod(view, today));
  const history = useFlowHistory(scope, view); // same key as TeamChartSections: no extra request
  const snapshots = useMetricSnapshots(scope); // likewise shared with the lead time trend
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
                previous={previous.data}
                history={history.data}
                snapshots={snapshots.data}
                view={view}
                phrase={phrase}
              />
            )}
          </QuerySection>
        )}
      </QuerySection>
    </>
  );
}
