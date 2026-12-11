import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { cn } from "cn";

import { useForecast, type Forecast } from "@/api/forecasts";
import { useForecastAccuracy } from "@/api/snapshots";
import {
  useBugMetrics,
  useDeliveryHealth,
  useFlowHistory,
  useFlowMetrics,
  useStateTimes,
  type BugMetrics,
  type DeliveryHealth,
  type FlowHistory,
  type FlowMetrics,
  type MetricsFilters,
  type MetricsScope,
  type StateTimes,
} from "@/api/metrics";
import { useTeams, type Team } from "@/api/teams";
import { useWorkItemStates } from "@/api/workItems";
import { SectionError } from "@/components/team/SectionError";
import { SectionNav } from "@/components/team/SectionNav";
import { TeamChartSections } from "@/components/team/TeamChartSections";
import { TeamHeader } from "@/components/team/TeamHeader";
import { TeamHealthSection, TeamMetricSections } from "@/components/team/TeamMetricSections";
import { TeamRiskSections } from "@/components/team/TeamRiskSections";
import { TeamSystemDiagram } from "@/components/team/TeamSystemDiagram";
import { Skeleton } from "@/components/ui/skeleton";
import { DiagramSkeleton } from "@/components/team/DiagramSkeleton";
import { bugSpike } from "@/lib/bugs";
import { teamHeadline, worstRegression } from "@/lib/headline";
import { useLastTeam } from "@/lib/lastTeam";
import {
  applyFiltersToSearchParams,
  effectiveFilters,
  filtersFromSearchParams,
  isRanged,
  itemFilters,
  periodDays,
  periodText,
  previousPeriod,
  rangeEnd,
} from "@/lib/metricsFilters";
import { pageSummary } from "@/lib/summary";
import { backlogShrinks, netFlowDetail, netPace as netPaceOf, type NetPace } from "@/lib/meaning";
import { forecastConfidence, freshness, type ForecastConfidence } from "@/lib/readings";
import { deriveTeamSystem, type TeamSystem } from "@/lib/teamSystem";

/** The team the URL names, else the last one viewed, else the first: never a blank picker (F7). */
function pickTeam(teams: Team[], fromUrl: string | null, last: string | undefined) {
  const byId = (id: string | null | undefined) => teams.find((t) => t.id === id);
  return byId(fromUrl) ?? byId(last) ?? teams[0];
}

export default function TeamPage() {
  const teams = useTeams();
  const [searchParams] = useSearchParams();
  const [last] = useLastTeam();
  if (teams.isError) {
    return <SectionError title="Teams" scope="page" onRetry={() => void teams.refetch()} />;
  }
  if (!teams.data) return <Skeleton className="h-40 w-full" />;
  const team = pickTeam(teams.data, searchParams.get("team"), last);
  if (!team) {
    return (
      <section className="flex max-w-prose flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">No teams yet</h1>
        <p className="text-muted-foreground">
          Teams arrive with the first sync.{" "}
          <Link to="/connectors" className="link">
            Open Connectors
          </Link>{" "}
          to set one up.
        </p>
      </section>
    );
  }
  // Keyed by team: the what-if, target date and toggles are one team's questions, not the next one's.
  return <TeamView key={team.id} team={team} teams={teams.data} />;
}

/** The page's sections in order; each id is an anchor target below. */
const SECTIONS = [
  { id: "work", label: "How work moves" },
  { id: "health", label: "Health" },
  { id: "now", label: "Right now" },
  { id: "dora", label: "DORA" },
  { id: "flow", label: "Flow" },
  { id: "evidence", label: "Evidence" },
];

type Q<T> = UseQueryResult<T>;

/**
 * The diagram's reading, or why there is none yet. It can't be drawn without
 * history, metrics, state times and states, so any of those failing is the
 * section's error. Bugs and forecast only feed a caption and a node: each may
 * fail on its own, but neither may still be loading, or "not loaded yet" would
 * show as a reading.
 */
function readSystem(q: {
  history: Q<FlowHistory>;
  metrics: Q<FlowMetrics>;
  stateTimes: Q<StateTimes>;
  states: Q<string[]>;
  bugs: Q<BugMetrics>;
  forecast: Q<Forecast>;
}) {
  const required = [q.history, q.metrics, q.stateTimes, q.states];
  const failed = required.filter((r) => r.isError);
  const settled =
    required.every((r) => r.isSuccess) && [q.bugs, q.forecast].every((r) => !r.isPending);
  const system =
    settled && q.history.data && q.metrics.data && q.stateTimes.data
      ? deriveTeamSystem({
          history: q.history.data,
          metrics: q.metrics.data,
          stateTimes: q.stateTimes.data,
          stateOrder: q.states.data ?? [],
          bugs: q.bugs.data,
          forecast: q.forecast.data,
        })
      : null;
  return { system, failed };
}

/** What the headline may lead with: the worst regression, a bug spike, and what it is compared with. */
function signalsOf(
  view: MetricsFilters,
  now: FlowMetrics | undefined,
  previous: FlowMetrics | undefined,
  bugs: BugMetrics | undefined,
) {
  const days = periodDays(view);
  return {
    regression: now ? worstRegression(now, previous) : null,
    bugSpike: bugSpike(bugs),
    comparedWith: days === 1 ? "the previous day" : `the previous ${days} days`,
  };
}

/** Undefined until the forecast and its accuracy history have settled; a failed history only drops that reason. */
function confidenceOf(
  forecast: Q<Forecast>,
  accuracy: ReturnType<typeof useForecastAccuracy>,
): ForecastConfidence | undefined {
  if (!forecast.data || accuracy.isPending) return undefined;
  return forecastConfidence(forecast.data, accuracy.data, new Date());
}

/**
 * Health and the previous period shape the sentence, so it waits for both (loaded or
 * failed) and writes once; a failed previous period only drops the regression. A period
 * change must not pair a fresh current period with a stale previous one (or the reverse).
 */
function headlineOf(
  system: TeamSystem | null,
  view: MetricsFilters,
  q: {
    health: Q<DeliveryHealth>;
    previousHealth: Q<DeliveryHealth>;
    metrics: Q<FlowMetrics>;
    previous: Q<FlowMetrics>;
    bugs: Q<BugMetrics>;
  },
) {
  const ready =
    system &&
    !q.health.isPending &&
    !q.previousHealth.isPending &&
    !q.previous.isPending &&
    !q.bugs.isPending &&
    q.bugs.isPlaceholderData === q.metrics.isPlaceholderData &&
    q.previous.isPlaceholderData === q.metrics.isPlaceholderData;
  if (!ready) return null;
  return teamHeadline(system, q.health.data, {
    ...signalsOf(view, q.metrics.data, q.previous.data, q.bugs.data),
    healthBefore: q.previousHealth.data?.score ?? null,
  });
}

/**
 * The previous period's flow and health, for the deltas and the headline. The health
 * query is the one the health strip makes, so it is fetched once.
 */
function usePreviousPeriod(scope: MetricsScope, view: MetricsFilters, today: Date) {
  const period = previousPeriod(view, today);
  return {
    previous: useFlowMetrics(scope, period),
    previousHealth: useDeliveryHealth(scope, period),
  };
}

/** Whether the backlog is shrinking; null without a system, and null when nothing remains (nothing to clear). */
function clearsOf(system: TeamSystem | null, forecast: Q<Forecast>) {
  if (!system || forecast.data?.remaining === 0) return null;
  return backlogShrinks(system.arrivalsPerWeek, system.completionsPerWeek);
}

/** The copied summary; a failed forecast refetch drops its line instead of copying a stale one. */
function summaryOf(i: {
  team: string;
  filters: MetricsFilters;
  metrics: Q<FlowMetrics>;
  headline: ReturnType<typeof headlineOf>;
  health: Q<DeliveryHealth>;
  forecast: Q<Forecast>;
  clears: boolean | null;
  confidence: ForecastConfidence | undefined;
  netPace: NetPace | null;
}) {
  return pageSummary({
    team: i.team,
    period: periodText(i.filters, i.metrics.data),
    headline: i.headline,
    health: i.health.data,
    forecast: i.forecast.isError ? undefined : i.forecast.data,
    clears: i.clears,
    ranged: isRanged(i.filters),
    lowConfidence: i.confidence?.level === "low",
    netPace: i.netPace,
  });
}

/** When the backlog clears at net pace (arrivals minus completions), if the system has loaded. */
function systemPace(system: ReturnType<typeof readSystem>["system"], today: Date) {
  return system
    ? netPaceOf(system.forecastRemaining, system.arrivalsPerWeek, system.completionsPerWeek, today)
    : null;
}

/** A failed query as the diagram's in-place error: why, and how to try again. */
function failureOf(q: { isError: boolean; error: unknown; refetch: () => unknown }) {
  return q.isError ? { error: q.error, retry: () => void q.refetch() } : undefined;
}

/** The forecast what-if in the URL (?assume=, set by the forecast section), if any. */
function assumedOf(params: URLSearchParams): number | null {
  const raw = params.get("assume");
  return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
}

/** The page's search after a filter or team change. */
function nextSearch(
  current: URLSearchParams,
  currentTeam: string,
  next: MetricsFilters,
  teamId: string,
): URLSearchParams {
  const params = new URLSearchParams(current);
  params.set("team", teamId);
  // A what-if is about one team's backlog: it does not follow a team switch.
  if (teamId !== currentTeam) params.delete("assume");
  applyFiltersToSearchParams(params, next);
  return params;
}

/**
 * A new period or filter keeps the last reading on screen, dimmed, until the new one
 * lands; the charts then move to it instead of blinking through skeletons. `shown` is
 * the period of the reading on screen, so section labels name the data they sit over.
 */
function useShownView(
  view: MetricsFilters,
  // ponytail: watches the view's own queries; the sections' extra ones (distribution,
  // aging) usually land with them. Lift their flags up if they visibly lag.
  queries: { isPlaceholderData: boolean }[],
): { refreshing: boolean; shown: MetricsFilters } {
  const refreshing = queries.some((q) => q.isPlaceholderData);
  const [shown, setShown] = useState(view);
  if (!refreshing && JSON.stringify(shown) !== JSON.stringify(view)) setShown(view);
  return { refreshing, shown };
}

function TeamView({ team, teams }: { team: Team; teams: Team[] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [last, setLast] = useLastTeam();
  const filters = useMemo(() => filtersFromSearchParams(searchParams), [searchParams]);
  useEffect(() => {
    if (last !== team.id) setLast(team.id);
  }, [last, team.id, setLast]);

  const update = (next: MetricsFilters, teamId = team.id) =>
    setSearchParams(nextSearch(searchParams, team.id, next, teamId));

  const scope = { teamId: team.id };
  // One period for the whole page, named explicitly: the API's own defaults differ per endpoint.
  const view = effectiveFilters(filters);
  const history = useFlowHistory(scope, view);
  const metrics = useFlowMetrics(scope, view);
  const stateTimes = useStateTimes(scope, view);
  const states = useWorkItemStates(scope);
  const health = useDeliveryHealth(scope, view);
  // One "today" per mount, so the previous period's query key stays stable across renders.
  const [today] = useState(() => new Date());
  const before = usePreviousPeriod(scope, view, today);
  const stateOrder = states.data ?? [];
  const bugs = useBugMetrics(team.id, view);
  const forecast = useForecast(scope, { filters: itemFilters(filters) });
  const accuracy = useForecastAccuracy(scope);

  const { system, failed } = readSystem({ history, metrics, stateTimes, states, bugs, forecast });
  const { refreshing, shown } = useShownView(view, [history, metrics, stateTimes, health, bugs]);

  const headline = headlineOf(system, view, { health, metrics, bugs, ...before });
  const clears = clearsOf(system, forecast);
  const confidence = confidenceOf(forecast, accuracy);
  const netPace = systemPace(system, today);
  const summary = summaryOf({
    team: team.name,
    filters,
    metrics,
    headline,
    health,
    forecast,
    clears,
    confidence,
    netPace,
  });

  return (
    <div className="flex flex-col gap-6">
      <TeamHeader
        teams={teams}
        team={team}
        filters={filters}
        states={stateOrder}
        headline={headline ?? (failed.length > 0 ? null : "loading")}
        period={periodText(filters, metrics.data)}
        fresh={freshness(history.data?.data_as_of ?? null, new Date())}
        summary={summary}
        refreshing={refreshing}
        // State options belong to the team, so its excluded states don't carry over.
        onTeamChange={(id) => update({ ...filters, excludeStates: undefined }, id)}
        onFiltersChange={update}
      />
      <SectionNav sections={SECTIONS} />
      <div
        aria-busy={refreshing}
        className={cn(
          "flex flex-col gap-6 transition-opacity duration-200",
          refreshing && "opacity-70",
        )}
      >
        <div id="work" className="scroll-mt-16">
          {failed.length > 0 ? (
            <SectionError
              title="System diagram"
              error={failed[0].error}
              onRetry={() => failed.forEach((q) => void q.refetch())}
            />
          ) : system ? (
            <section aria-labelledby="how-work-moves">
              <TeamSystemDiagram
                system={system}
                rangeEnd={rangeEnd(filters)}
                confidence={confidence}
                netPace={netPace}
                whatIf={assumedOf(searchParams)}
                bugsFailure={failureOf(bugs)}
                forecastFailure={failureOf(forecast)}
              />
            </section>
          ) : (
            <DiagramSkeleton />
          )}
        </div>
        <TeamHealthSection
          scope={scope}
          view={view}
          labels={shown}
          health={health}
          today={today}
          clears={clears}
        />
        <TeamRiskSections
          ranged={isRanged(filters)}
          scope={scope}
          view={view}
          order={stateOrder}
          forecast={forecast}
          netNote={system ? netFlowDetail(system.arrivalsPerWeek, system.completionsPerWeek) : null}
          netPace={netPace}
          clears={clears}
        />
        <TeamMetricSections scope={scope} view={view} labels={shown} previous={before.previous} />
        <TeamChartSections
          scope={scope}
          view={view}
          labels={shown}
          order={stateOrder}
          today={today}
        />
      </div>
    </div>
  );
}
