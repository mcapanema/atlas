import {
  useDeliveryHealth,
  useDora,
  useFlowHistory,
  useFlowMetrics,
  useStateTimes,
} from "@/api/metrics";
import type { DeliveryHealth, FlowMetrics, MetricsFilters, MetricsScope } from "@/api/metrics";
import { useMetricSnapshots } from "@/api/snapshots";
import type { UseQueryResult } from "@tanstack/react-query";

import { DoraSection } from "@/components/team/DoraSection";
import { FlowFigures } from "@/components/team/FlowFigures";
import { HealthStrip } from "@/components/team/HealthStrip";
import { QuerySection } from "@/components/team/QuerySection";
import { periodDays, previousPeriod, windowLabel, windowPhrase } from "@/lib/metricsFilters";

/** Health, delivery performance and flow figures: each on its own query and its own error. */
export function TeamMetricSections({
  scope,
  view,
  health,
  previous,
  today,
  regression,
  comparedWith,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  health: UseQueryResult<DeliveryHealth>;
  /** The previous period's flow metrics (the page's query); loading or failing only drops deltas. */
  previous: UseQueryResult<FlowMetrics>;
  /** The page's one "today", so the previous period's query key stays stable. */
  today: Date;
  /** The regression the headline reports, if it does; health notes it scores one period alone. */
  regression?: string | null;
  comparedWith?: string;
}) {
  const previousHealth = useDeliveryHealth(scope, previousPeriod(view, today));
  const dora = useDora(scope.teamId, view);
  const metrics = useFlowMetrics(scope, view);
  const stateTimes = useStateTimes(scope, view);
  // Not through QuerySection: loading or failing only drops sparklines.
  const history = useFlowHistory(scope, view); // same key as TeamChartSections: no extra request
  const snapshots = useMetricSnapshots(scope); // likewise shared with the lead time trend
  const windowText = windowLabel(view);
  const phrase = windowPhrase(view);
  return (
    <>
      <div id="health" className="scroll-mt-16">
        <QuerySection title="Delivery health" query={health}>
          {(h) => (
            <HealthStrip
              health={h}
              previous={previousHealth.data}
              days={periodDays(view)}
              regression={regression}
              comparedWith={comparedWith}
            />
          )}
        </QuerySection>
      </div>
      <QuerySection title="Delivery performance" query={dora}>
        {(d) => <DoraSection data={d} window={windowText} phrase={phrase} />}
      </QuerySection>
      <div id="flow" className="scroll-mt-16">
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
      </div>
    </>
  );
}
