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
import { periodBottleneck } from "@/lib/teamSystem";
import { StateTimeSection } from "@/components/team/StateTimeSection";
import {
  itemFilters,
  periodDays,
  previousPeriod,
  windowLabel,
  windowPhrase,
} from "@/lib/metricsFilters";
import { CHART_WINDOW_DAYS } from "@/lib/windows";

/**
 * Everything below the flow figures, in the classic order: cumulative flow,
 * throughput, WIP, lead time, bugs, time in state, aging work, forecast. Each
 * section is its own query with its own error, so one failure blanks nothing else.
 */
export function TeamChartSections({
  scope,
  view,
  order,
  forecast,
  today,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The team's workflow order, for badging states by kind. */
  order: string[];
  /** The page's one forecast query, shared with the system diagram. */
  forecast: UseQueryResult<Forecast>;
  /** The page's one "today", so the previous period's query key stays stable. */
  today: Date;
}) {
  const history = useFlowHistory(scope, view);
  const distribution = useLeadTimeDistribution(scope, view);
  const snapshots = useMetricSnapshots(scope); // type/state filters can't apply to saved snapshots
  const bugs = useBugMetrics(scope.teamId, view);
  const previousBugs = useBugMetrics(scope.teamId, previousPeriod(view, today));
  // These two don't follow the period: item filters only, and time in state keeps its 90 days.
  const items = itemFilters(view);
  const stateTimes = useStateTimes(scope, { ...items, windowDays: CHART_WINDOW_DAYS });
  const aging = useAgingWip(scope, items);
  // The diagram's state times (same query, so cached): its bottleneck over the selected period.
  const periodTimes = useStateTimes(scope, view).data;
  const periodState = periodTimes
    ? periodBottleneck(periodTimes.states, periodTimes.bottleneck).state
    : null;
  const period = periodState === null ? null : { state: periodState };
  const chartLabel = windowLabel(view);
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
            windowText={chartLabel}
            phrase={windowPhrase(view)}
            typeFiltered={(view.types?.length ?? 0) > 0}
            previous={previousBugs.data}
            days={periodDays(view)}
          />
        )}
      </QuerySection>
      <QuerySection title="Time in state" query={stateTimes}>
        {(st) =>
          st.states.length > 0 ? <StateTimeSection data={st} order={order} period={period} /> : null
        }
      </QuerySection>
      <QuerySection title="In progress now" query={aging}>
        {(a) => (a.items.length > 0 ? <AgingWorkSection data={a} order={order} /> : null)}
      </QuerySection>
      <ForecastSection scope={scope} filters={items} forecast={forecast} />
    </>
  );
}
