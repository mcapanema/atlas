import { useEffect, useRef, type ReactNode } from "react";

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
import { useIsMobile } from "@/components/ui/use-mobile";
import { periodDays, previousPeriod, windowLabel, windowPhrase } from "@/lib/metricsFilters";

/**
 * On a phone the charts fold under their heading (they are ~3,700px); from 768px up they just render.
 * It folds below 768px (`useIsMobile`, the sidebar's breakpoint) while the diagram compacts below `sm` (640px),
 * so between 640 and 767px the diagram is in its desktop layout and Evidence is folded.
 */
function PhoneFold({ children }: { children: ReactNode }) {
  const phone = useIsMobile();
  const fold = useRef<HTMLDetailsElement>(null);
  // The section nav's Evidence link opens the fold, so it lands on the charts, not a closed line.
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== "#evidence" || !fold.current) return;
      fold.current.open = true;
      // The browser scrolled while the fold was closed; scroll again now that it has height.
      document.getElementById("evidence")?.scrollIntoView?.();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [phone]);
  if (!phone) return children;
  return (
    <details ref={fold}>
      <summary className="w-fit cursor-pointer max-sm:py-3 rounded-xs text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        Show the evidence charts
      </summary>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </details>
  );
}

/**
 * The evidence behind the figures: cumulative flow, throughput, WIP, lead time,
 * bugs, time in state. Each section is its own query with its own error, so one
 * failure blanks nothing else.
 */
export function TeamChartSections({
  scope,
  view,
  labels = view,
  order,
  today,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  /** The page's period, named explicitly (see effectiveFilters). */
  view: MetricsFilters;
  /** The period whose reading is on screen: the old one while a new period loads. */
  labels?: MetricsFilters;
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
  const chartLabel = windowLabel(labels);
  return (
    <ChartGroup title="Evidence" id="evidence">
      <PhoneFold>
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
              phrase={windowPhrase(labels)}
              typeFiltered={(view.types?.length ?? 0) > 0}
              previous={previousBugs.data}
              days={periodDays(labels)}
            />
          )}
        </QuerySection>
        <QuerySection title="Time in state" query={stateTimes}>
          {(st) =>
            st.states.length > 0 ? (
              <StateTimeSection data={st} order={order} window={chartLabel} />
            ) : null
          }
        </QuerySection>
      </PhoneFold>
    </ChartGroup>
  );
}
