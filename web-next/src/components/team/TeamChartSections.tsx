import type { UseQueryResult } from "@tanstack/react-query";

import type { Forecast } from "@/api/forecasts";
import {
  useAgingWip,
  useBugMetrics,
  useFlowHistory,
  useLeadTimeDistribution,
  useStateTimes,
} from "@/api/metrics";
import type { MetricsFilters, MetricsScope } from "@/api/metrics";
import { useMetricSnapshots } from "@/api/snapshots";
import { AgingWorkSection } from "@/components/team/AgingWorkSection";
import { BugsSection } from "@/components/team/BugsSection";
import { FlowCharts } from "@/components/team/FlowCharts";
import { ForecastSection } from "@/components/team/ForecastSection";
import { LeadTimeCharts } from "@/components/team/LeadTimeCharts";
import { QuerySection } from "@/components/team/QuerySection";
import { StateTimeSection } from "@/components/team/StateTimeSection";
import { windowLabel } from "@/lib/metricsFilters";
import { CHART_WINDOW_DAYS, STATS_WINDOW_DAYS } from "@/lib/windows";

/**
 * Everything below the flow figures, in the classic order: cumulative flow,
 * throughput, WIP, lead time, bugs, time in state, aging work, forecast. Each
 * section is its own query with its own error, so one failure blanks nothing else.
 */
export function TeamChartSections({
  scope,
  filters,
  order,
  forecast,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  filters: MetricsFilters;
  /** The team's workflow order, for badging states by kind. */
  order: string[];
  /** The page's one forecast query, shared with the system diagram. */
  forecast: UseQueryResult<Forecast>;
}) {
  const history = useFlowHistory(scope, filters);
  const distribution = useLeadTimeDistribution(scope, filters);
  const snapshots = useMetricSnapshots(scope); // the persisted trend is deliberately unfiltered
  const bugs = useBugMetrics(scope.teamId, filters);
  const stateTimes = useStateTimes(scope, filters);
  const aging = useAgingWip(scope, filters);
  const chartLabel = windowLabel(filters, CHART_WINDOW_DAYS);
  return (
    <>
      <QuerySection title="Flow charts" query={history}>
        {(h) => <FlowCharts history={h} chartLabel={chartLabel} />}
      </QuerySection>
      <QuerySection title="Lead time charts" query={distribution}>
        {(d) => (
          <QuerySection title="Lead time charts" query={snapshots}>
            {(s) => <LeadTimeCharts distribution={d} snapshots={s} chartLabel={chartLabel} />}
          </QuerySection>
        )}
      </QuerySection>
      <QuerySection title="Bugs" query={bugs}>
        {(b) => (
          <BugsSection
            data={b}
            teamId={scope.teamId}
            windowText={windowLabel(filters, STATS_WINDOW_DAYS)}
            typeFiltered={(filters.types?.length ?? 0) > 0}
          />
        )}
      </QuerySection>
      <QuerySection title="Time in state" query={stateTimes}>
        {(st) => (st.states.length > 0 ? <StateTimeSection data={st} order={order} /> : null)}
      </QuerySection>
      <QuerySection title="Aging work" query={aging}>
        {(a) => (a.items.length > 0 ? <AgingWorkSection data={a} order={order} /> : null)}
      </QuerySection>
      <ForecastSection scope={scope} filters={filters} forecast={forecast} />
    </>
  );
}
