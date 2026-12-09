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

/** Health, on its own query (and the previous period's) and its own error. */
export function TeamHealthSection({
  scope,
  view,
  labels = view,
  health,
  today,
  clears,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The period whose reading is on screen: the old one while a new period loads. */
  labels?: MetricsFilters;
  health: UseQueryResult<DeliveryHealth>;
  /** The page's one "today", so the previous period's query key stays stable. */
  today: Date;
  clears?: boolean | null;
}) {
  const previousHealth = useDeliveryHealth(scope, previousPeriod(view, today));
  return (
    <div id="health" className="scroll-mt-16">
      <QuerySection title="Health" query={health}>
        {(h) => (
          <HealthStrip
            health={h}
            previous={previousHealth.data}
            days={periodDays(labels)}
            clears={clears}
          />
        )}
      </QuerySection>
    </div>
  );
}

/** DORA and flow figures: each on its own query and its own error. */
export function TeamMetricSections({
  scope,
  view,
  labels = view,
  previous,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The period whose reading is on screen: the old one while a new period loads. */
  labels?: MetricsFilters;
  /** The previous period's flow metrics (the page's query); loading or failing only drops deltas. */
  previous: UseQueryResult<FlowMetrics>;
}) {
  const dora = useDora(scope.teamId, view);
  const metrics = useFlowMetrics(scope, view);
  const stateTimes = useStateTimes(scope, view);
  // Not through QuerySection: loading or failing only drops sparklines.
  const history = useFlowHistory(scope, view); // same key as TeamChartSections: no extra request
  const snapshots = useMetricSnapshots(scope); // likewise shared with the lead time trend
  const windowText = windowLabel(labels);
  const phrase = windowPhrase(labels);
  return (
    <>
      {/* The nav target is a wrapper, like #health and #flow, so it exists while DORA loads or fails. */}
      <div id="dora" className="scroll-mt-16">
        <QuerySection title="DORA" query={dora}>
          {(d) => <DoraSection data={d} window={windowText} phrase={phrase} />}
        </QuerySection>
      </div>
      <div id="flow" className="scroll-mt-16">
        <QuerySection title="Flow" query={metrics}>
          {(m) => (
            <QuerySection title="Flow" query={stateTimes}>
              {(st) => (
                <FlowFigures
                  metrics={m}
                  stateTimes={st}
                  previous={previous.data}
                  history={history.data}
                  snapshots={snapshots.data}
                  view={labels}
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
