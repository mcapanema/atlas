import {
  useBugMetrics,
  useFlowHistory,
  useLeadTimeDistribution,
  useStateTimes,
} from "@/api/metrics";
import type { MetricsFilters, MetricsScope } from "@/api/metrics";
import { useMetricSnapshots } from "@/api/snapshots";
import { BugsSection } from "@/components/team/BugsSection";
import { ChartGroup } from "@/components/team/ChartCard";
import { FlowCharts } from "@/components/team/FlowCharts";
import { LeadTimeCharts } from "@/components/team/LeadTimeCharts";
import { QuerySection } from "@/components/team/QuerySection";
import { StateTimeSection } from "@/components/team/StateTimeSection";
import {
  isRanged,
  periodDays,
  previousPeriod,
  windowLabel,
  windowPhrase,
} from "@/lib/metricsFilters";

/**
 * The evidence behind the figures: cumulative flow, throughput, WIP, lead time,
 * bugs, time in state. Each section is its own query with its own error, so one
 * failure blanks nothing else.
 */
export function TeamChartSections({
  scope,
  view,
  order,
  today,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The team's workflow order, for badging states by kind. */
  order: string[];
  /** The page's one "today", so the previous period's query key stays stable. */
  today: Date;
}) {
  const history = useFlowHistory(scope, view);
  const distribution = useLeadTimeDistribution(scope, view);
  const snapshots = useMetricSnapshots(scope); // type/state filters can't apply to saved snapshots
  const bugs = useBugMetrics(scope.teamId, view);
  const previousBugs = useBugMetrics(scope.teamId, previousPeriod(view, today));
  // The diagram reads this same query (same key), so its numbers and the table's agree.
  const stateTimes = useStateTimes(scope, view);
  const chartLabel = windowLabel(view);
  return (
    <ChartGroup title="Evidence" id="evidence">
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
          st.states.length > 0 ? (
            <StateTimeSection data={st} order={order} window={chartLabel} ranged={isRanged(view)} />
          ) : null
        }
      </QuerySection>
    </ChartGroup>
  );
}
