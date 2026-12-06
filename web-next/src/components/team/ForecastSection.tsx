import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useForecast, type Forecast } from "@/api/forecasts";
import { useFlowHistory, type MetricsFilters, type MetricsScope } from "@/api/metrics";
import { useForecastAccuracy, type ForecastAccuracy } from "@/api/snapshots";
import { Distribution } from "@/components/charts/Distribution";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forecastDistribution, forecastTooltip } from "@/lib/chartData";
import { formatDay } from "@/lib/dates";
import {
  forecastConfidence,
  freshness,
  MIN_EVALUATED_FORECASTS,
  STALE_THROUGHPUT_DAYS,
  type ForecastConfidenceReason,
} from "@/lib/readings";
import { basisDays } from "@/lib/teamSystem";
import { firstSentence } from "@/lib/firstSentence";
import { ChartCard, ChartEmpty } from "./ChartCard";
import { QuerySection } from "./QuerySection";

const REASON: Record<ForecastConfidenceReason, string> = {
  "few-evaluated": `fewer than ${MIN_EVALUATED_FORECASTS} past forecasts have been checked against what happened`,
  "stale-throughput": `nothing was completed in the last ${STALE_THROUGHPUT_DAYS} days, and the forecast replays past throughput`,
  "no-completions": "this scope has never completed an item",
};

function methodHelp(days: number, trials: number): string {
  return `Runs ${trials.toLocaleString("en-US")} simulations of the remaining work. Each simulated day draws a completion count from this scope's actual daily throughput over its last ${days} days of history (the team's forecast history, set in Metric rules; shorter for a young scope), zero-throughput days included. Each bar is how many simulations finished on that date; the dashed lines mark P50 and P85.`;
}

function Date3({ label, help, iso }: { label: string; help: string; iso: string }) {
  return (
    <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
      <dt className="text-xs text-muted-foreground" title={help}>
        {label}
      </dt>
      <dd className="font-mono text-xl font-medium tabular-nums">{formatDay(iso)}</dd>
    </div>
  );
}

/** "1 forecast evaluated — too few to judge" says what a lone hit rate cannot; the rate shows only with trust. */
function Accuracy({ accuracy, trusted }: { accuracy: ForecastAccuracy; trusted: boolean }) {
  const n = accuracy.evaluated;
  if (n === 0) return null;
  if (n < MIN_EVALUATED_FORECASTS) {
    return (
      <p className="text-sm text-muted-foreground">
        {n} {n === 1 ? "forecast" : "forecasts"} evaluated — too few to judge
      </p>
    );
  }
  if (!trusted || accuracy.p85_hit_rate === null) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Past forecasts within P85:{" "}
      <span className="font-mono tabular-nums">{Math.round(accuracy.p85_hit_rate * 100)}%</span>{" "}
      across {n} evaluated
    </p>
  );
}

/** The evidence behind the dates: completions counted, over how many days, and how fresh. */
function Evidence({
  completions,
  days,
  dataAsOf,
}: {
  completions: number | null;
  days: number;
  dataAsOf: string | null;
}) {
  const synced = freshness(dataAsOf, new Date())?.label;
  // The forecast replays its own history, not the page's period (which can be far shorter).
  const base =
    completions === null
      ? `${days}-day basis`
      : `${days}-day basis: ${completions} ${completions === 1 ? "completion" : "completions"}`;
  return (
    <p className="text-xs text-muted-foreground">
      {base}
      {synced ? ` · ${synced.charAt(0).toLowerCase()}${synced.slice(1)}` : ""}
    </p>
  );
}

/**
 * The odds of finishing by a picked date. That is a second simulation run, so it
 * answers only the odds: every date on the page stays the one run the diagram shows.
 */
function TargetOdds({
  scope,
  filters,
  target,
  onTarget,
  remaining,
}: {
  scope: MetricsScope;
  filters: MetricsFilters;
  remaining: number | undefined;
  target: string | undefined;
  onTarget: (value: string | undefined) => void;
}) {
  const asked = useForecast(scope, {
    filters,
    targetDate: target,
    remaining,
    enabled: target !== undefined,
  });
  const odds = asked.data?.confidence;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor="forecast-target">Confidence of finishing by</Label>
      <Input
        id="forecast-target"
        type="date"
        className="w-auto"
        value={target ?? ""}
        onChange={(e) => onTarget(e.target.value || undefined)}
      />
      <span aria-live="polite" className="text-sm">
        {target && odds != null && !asked.isPlaceholderData
          ? `${Math.round(odds * 100)}% of simulations finish by ${formatDay(target)}`
          : null}
      </span>
    </div>
  );
}

const REMAINING_DEBOUNCE_MS = 400;

/** A what-if backlog size: only a non-negative whole number counts; anything else is "no override". */
function parseRemaining(draft: string): number | undefined {
  return /^\d+$/.test(draft) ? Number(draft) : undefined;
}

function AssumeRemaining({
  real,
  draft,
  onDraft,
  assumed,
  busy,
}: {
  real: number;
  assumed: number | undefined;
  busy: boolean;
  draft: string;
  onDraft: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor="forecast-remaining">Assume remaining items</Label>
      <Input
        id="forecast-remaining"
        type="number"
        min={0}
        step={1}
        className="w-28"
        placeholder={String(real)}
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
      />
      {assumed !== undefined && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {busy ? "Updating…" : `Assuming ${assumed} remaining items instead of ${real}.`}
        </p>
      )}
    </div>
  );
}

function Body({
  forecast,
  real,
  assumed,
  busy,
  draft,
  onDraft,
  accuracy,
  scope,
  filters,
  target,
  onTarget,
}: {
  forecast: Forecast;
  /** The real backlog size, shown as the what-if input's placeholder. */
  real: number;
  assumed: number | undefined;
  busy: boolean;
  draft: string;
  onDraft: (value: string) => void;
  accuracy: ForecastAccuracy | undefined;
  scope: MetricsScope;
  filters: MetricsFilters;
  target: string | undefined;
  onTarget: (value: string | undefined) => void;
}) {
  const days = basisDays(forecast);
  const history = useFlowHistory(scope, {
    types: filters.types,
    excludeStates: filters.excludeStates,
    windowDays: days,
  });
  const { completion } = forecast;
  if (!completion) return <ChartEmpty>Not enough delivery history to forecast.</ChartEmpty>;
  const confidence = forecastConfidence(forecast, accuracy, new Date());
  const completions = history.data
    ? history.data.buckets.reduce((sum, b) => sum + b.completed, 0)
    : null;
  const { rows, marks } = forecastDistribution(completion.outcomes, forecast.window_end, {
    p50Date: completion.p50_date,
    p85Date: completion.p85_date,
    targetDate: target,
  });
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1">
          <dt className="text-xs text-muted-foreground">Remaining</dt>
          <dd className="font-mono text-xl font-medium tabular-nums">{forecast.remaining}</dd>
        </div>
        <Date3
          label="P50 finish"
          help="Half the simulations finished by this date."
          iso={completion.p50_date}
        />
        <Date3
          label="P85 finish"
          help="85% of simulations finished by then. The date to commit to."
          iso={completion.p85_date}
        />
        <Date3
          label="P95 finish"
          help="95% of simulations finished by then."
          iso={completion.p95_date}
        />
      </dl>
      <p className="text-xs text-muted-foreground">
        Based on completions in the last {days} days, whatever period is selected above.
      </p>
      <Evidence completions={completions} days={days} dataAsOf={history.data?.data_as_of ?? null} />
      {confidence.level === "low" ? (
        <p role="note" className="text-sm font-medium">
          Low confidence: {confidence.reasons.map((r) => REASON[r]).join("; and ")}.
        </p>
      ) : null}
      {accuracy ? <Accuracy accuracy={accuracy} trusted={confidence.level === "ok"} /> : null}
      <AssumeRemaining real={real} draft={draft} onDraft={onDraft} assumed={assumed} busy={busy} />
      <TargetOdds
        scope={scope}
        filters={filters}
        remaining={assumed}
        target={target}
        onTarget={onTarget}
      />
      <Distribution
        label="Forecast finish dates"
        rows={rows}
        marks={marks}
        seriesLabel="Simulations"
        yTitle="Simulations"
        xTitle="Finish date"
        describe={(row) => forecastTooltip(row, completion.trials)}
      />
    </>
  );
}

/** Completion forecast: when the remaining work finishes, and how far to trust it. */
export function ForecastSection({
  scope,
  filters,
  forecast,
}: {
  scope: Required<Pick<MetricsScope, "teamId">>;
  filters: MetricsFilters;
  /** The page's one forecast query (the diagram reads the same one). */
  forecast: UseQueryResult<Forecast>;
}) {
  const [target, setTarget] = useState<string>();
  const [draft, setDraft] = useState("");
  const [assumed, setAssumed] = useState<number>();
  useEffect(() => {
    const timer = setTimeout(() => setAssumed(parseRemaining(draft)), REMAINING_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  // The what-if runs its own query so the diagram, which shares `forecast`, stays on the real backlog.
  const whatIf = useForecast(scope, {
    filters,
    remaining: assumed,
    enabled: assumed !== undefined,
  });
  const accuracy = useForecastAccuracy(scope);
  return (
    <QuerySection title="Completion forecast" query={forecast}>
      {(f) => {
        const help = f.completion
          ? methodHelp(basisDays(f), f.completion.trials)
          : "Simulates the remaining work against past throughput.";
        return (
          <ChartCard title="Completion forecast" help={[help]} description={firstSentence(help)}>
            <Body
              forecast={assumed !== undefined && whatIf.data ? whatIf.data : f}
              real={f.remaining}
              assumed={assumed}
              busy={whatIf.isFetching}
              draft={draft}
              onDraft={setDraft}
              accuracy={accuracy.data}
              scope={scope}
              filters={filters}
              target={target}
              onTarget={setTarget}
            />
          </ChartCard>
        );
      }}
    </QuerySection>
  );
}
