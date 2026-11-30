import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "./client";

export type OpenStateType = "triage" | "backlog" | "unstarted" | "started";
export type WorkItemTypeName = "story" | "task" | "bug" | "spike" | "other";
export interface TypeLabel {
  label: string;
  type: WorkItemTypeName;
}

/** Every per-team rule (app/domain/metric_rules): how metrics are computed, plus meeting defaults. */
export interface MetricRules {
  exclude_born_done: boolean;
  move_back_ends_wip: boolean;
  restart_clock_after_move_back: boolean;
  reopen_completion: "last" | "first";
  done_then_canceled: "delivered" | "canceled";
  healthy_min: number;
  warning_min: number;
  predictability_floor: number;
  stability_best_weeks: number;
  stability_worst_weeks: number;
  aging_percentile: number;
  aging_history_days: number;
  health_min_sample: number;
  weight_predictability: number;
  weight_efficiency: number;
  weight_flow: number;
  weight_stability: number;
  weight_risk: number;
  timezone: string;
  /** Sorted ISO weekdays, 1 = Monday … 7 = Sunday. */
  working_days: number[];
  /** Sorted ISO dates (YYYY-MM-DD) that durations skip, like non-working days. */
  holidays: string[];
  daily_bucket_max_days: number;
  forecast_history_days: number;
  /** ISO calendar date, or null when the start is estimated. */
  tracked_since: string | null;
  count_parent_issues: boolean;
  count_sub_issues: boolean;
  lead_time_start: "created" | "triage_exit";
  done_then_reopened: "delivered" | "reopened";
  canceled_then_reopened: "canceled" | "reopened";
  blocked_label_pattern: boolean;
  blocked_label_names: string[];
  blocked_by_relations: boolean;
  blocked_state_pattern: boolean;
  blocked_state_names: string[];
  wait_state_names: string[];
  incident_label_names: string[];
  incident_source: "auto" | "tracker" | "datadog";
  remaining_state_types: OpenStateType[];
  remaining_iterations: "any" | "current";
  type_labels: TypeLabel[];
  sprint_length_days: number;
}

export type RuleName = keyof MetricRules;
export type RuleValue = MetricRules[RuleName];
/** A PATCH body: a value overrides the rule, null makes it inherit again. */
export type RuleChanges = Partial<Record<RuleName, RuleValue | null>>;

export interface RecomputeStatus {
  state: "idle" | "running" | "failed";
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface MetricRulesView {
  built_in: MetricRules;
  inherited: MetricRules;
  overrides: Partial<MetricRules>;
  effective: MetricRules;
  recompute: RecomputeStatus;
}

/** One team's layer in a shared rules file: teams travel by source id and name (ADR-0019). */
export interface SharedTeamRules {
  name: string;
  external_id: string | null;
  overrides: Partial<MetricRules>;
}

/** An exported rules file. */
export interface SharedRules {
  format: "atlas-metric-rules";
  version: 1;
  exported_at: string;
  workspace: Partial<MetricRules>;
  teams: SharedTeamRules[];
}

export interface RulesImportResult {
  imported_teams: string[];
  skipped_teams: string[];
  // The file's teams whose name matches several teams here.
  ambiguous_teams: string[];
  rules: MetricRulesView;
}

/** The workspace default (an organization) or one team. */
export type RulesScope = { kind: "organization"; id: string } | { kind: "team"; id: string };

const POLL_MS = 2_000;

function rulesPath(scope: RulesScope): string {
  const collection = scope.kind === "organization" ? "organizations" : "teams";
  return `/api/${collection}/${scope.id}/metric-rules`;
}

function rulesKey(scope: RulesScope | undefined) {
  return ["metric-rules", scope?.kind, scope?.id] as const;
}

export function useMetricRules(scope: RulesScope | undefined) {
  return useQuery({
    queryKey: rulesKey(scope),
    queryFn: () => apiFetch<MetricRulesView>(rulesPath(scope as RulesScope)),
    enabled: scope !== undefined,
    // Poll while the history rewrite runs, so the banner clears by itself.
    refetchInterval: (query) => (query.state.data?.recompute.state === "running" ? POLL_MS : false),
  });
}

export function useSaveMetricRules(scope: RulesScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: RuleChanges) =>
      apiFetch<MetricRulesView>(rulesPath(scope), {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),
    onSuccess: (view) => {
      queryClient.setQueryData(rulesKey(scope), view);
      // Rules move numbers on every page: refetch everything else cached.
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== "metric-rules",
      });
    },
  });
}

export function fetchSharedRules(organizationId: string): Promise<SharedRules> {
  return apiFetch<SharedRules>(`/api/organizations/${organizationId}/metric-rules/export`);
}

export function useImportMetricRules(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    // The parsed file goes as-is; the API validates its shape.
    mutationFn: (file: unknown) =>
      apiFetch<RulesImportResult>(`/api/organizations/${organizationId}/metric-rules/import`, {
        method: "POST",
        body: JSON.stringify(file),
      }),
    onSuccess: (result) => {
      // The fresh view lands first, so a form remounted on success starts from it.
      const workspace = rulesKey({ kind: "organization", id: organizationId });
      queryClient.setQueryData(workspace, result.rules);
      // Rules move numbers on every page, and the teams' rules changed too.
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryHash !== JSON.stringify(workspace),
      });
    },
  });
}

export function useRecomputeHistory(organizationId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      if (organizationId === undefined) throw new Error("No organization to recompute");
      return apiFetch<MetricRulesView>(
        `/api/organizations/${organizationId}/metric-rules/recompute`,
        {
          method: "POST",
        },
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["metric-rules"] }),
  });
}
