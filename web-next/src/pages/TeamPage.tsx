import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useForecast } from "@/api/forecasts";
import {
  useBugMetrics,
  useDeliveryHealth,
  useFlowHistory,
  useFlowMetrics,
  useStateTimes,
  type MetricsFilters,
} from "@/api/metrics";
import { useTeams, type Team } from "@/api/teams";
import { useWorkItemStates } from "@/api/workItems";
import { SectionError } from "@/components/team/SectionError";
import { TeamChartSections } from "@/components/team/TeamChartSections";
import { TeamHeader } from "@/components/team/TeamHeader";
import { TeamMetricSections } from "@/components/team/TeamMetricSections";
import { TeamSystemDiagram } from "@/components/team/TeamSystemDiagram";
import { Skeleton } from "@/components/ui/skeleton";
import { teamHeadline } from "@/lib/headline";
import { useLastTeam } from "@/lib/lastTeam";
import {
  applyFiltersToSearchParams,
  effectiveFilters,
  filtersFromSearchParams,
  itemFilters,
  periodText,
} from "@/lib/metricsFilters";
import { freshness } from "@/lib/readings";
import { deriveTeamSystem } from "@/lib/teamSystem";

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
    return <SectionError title="Teams" onRetry={() => void teams.refetch()} />;
  }
  if (!teams.data) return <Skeleton className="h-40 w-full" />;
  const team = pickTeam(teams.data, searchParams.get("team"), last);
  if (!team) {
    return (
      <section className="flex max-w-prose flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">No teams yet</h1>
        <p className="text-muted-foreground">
          Teams arrive with the first sync.{" "}
          <Link to="/connectors" className="underline underline-offset-4">
            Open Connectors
          </Link>{" "}
          to set one up.
        </p>
      </section>
    );
  }
  return <TeamView team={team} teams={teams.data} />;
}

function TeamView({ team, teams }: { team: Team; teams: Team[] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [last, setLast] = useLastTeam();
  const filters = useMemo(() => filtersFromSearchParams(searchParams), [searchParams]);
  useEffect(() => {
    if (last !== team.id) setLast(team.id);
  }, [last, team.id, setLast]);

  const update = (next: MetricsFilters, teamId = team.id) => {
    const params = new URLSearchParams(searchParams);
    params.set("team", teamId);
    applyFiltersToSearchParams(params, next);
    setSearchParams(params);
  };

  const scope = { teamId: team.id };
  // One period for the whole page, named explicitly: the API's own defaults differ per endpoint.
  const view = effectiveFilters(filters);
  const history = useFlowHistory(scope, view);
  const metrics = useFlowMetrics(scope, view);
  const stateTimes = useStateTimes(scope, view);
  const states = useWorkItemStates(scope);
  const health = useDeliveryHealth(scope, view);
  const stateOrder = states.data ?? [];
  const bugs = useBugMetrics(team.id, view);
  const forecast = useForecast(scope, { filters: itemFilters(filters) });

  // The diagram reads all six; until each settles it must not show a reading
  // that is really "not loaded yet" (or "failed"), so they gate it together.
  const parts = [history, metrics, stateTimes, states, bugs, forecast];
  const failed = parts.filter((q) => q.isError);
  const settled = parts.every((q) => q.isSuccess);
  const system =
    settled && history.data && metrics.data && stateTimes.data
      ? deriveTeamSystem({
          history: history.data,
          metrics: metrics.data,
          stateTimes: stateTimes.data,
          stateOrder,
          bugs: bugs.data,
          forecast: forecast.data,
        })
      : null;

  return (
    <div className="flex flex-col gap-6">
      <TeamHeader
        teams={teams}
        team={team}
        filters={filters}
        states={stateOrder}
        headline={system ? teamHeadline(system, health.data) : null}
        period={periodText(filters, metrics.data)}
        fresh={freshness(history.data?.data_as_of ?? null, new Date())}
        // State options belong to the team, so its excluded states don't carry over.
        onTeamChange={(id) => update({ ...filters, excludeStates: undefined }, id)}
        onFiltersChange={update}
      />
      {failed.length > 0 ? (
        <SectionError
          title="System diagram"
          onRetry={() => failed.forEach((q) => void q.refetch())}
        />
      ) : system ? (
        <TeamSystemDiagram system={system} />
      ) : (
        <Skeleton className="h-32 w-full" />
      )}
      <TeamMetricSections scope={scope} view={view} health={health} />
      <TeamChartSections scope={scope} view={view} order={stateOrder} forecast={forecast} />
    </div>
  );
}
