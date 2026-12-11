import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";

import { useForecast, type Forecast } from "@/api/forecasts";
import { useFlowHistory, type MetricsFilters, type MetricsScope } from "@/api/metrics";
import { useForecastAccuracy, type ForecastAccuracy } from "@/api/snapshots";
import { Distribution } from "@/components/charts/Distribution";
import { ForecastFan } from "@/components/charts/ForecastFan";
import { forecastFan } from "@/lib/fan";
import { Button } from "@/components/ui/button";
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
import { NO_NEW_WORK, type NetPace } from "@/lib/meaning";
import { ForecastVerdict } from "./ForecastVerdict";
import { ChartCard, ChartEmpty } from "./ChartCard";
import { FINISH_HELP, FinishDates } from "./FinishDates";
import { QuerySection } from "./QuerySection";

/** Why confidence is low; `evaluated` counts the past forecasts checked so far. */
function reasonText(reason: ForecastConfidenceReason, evaluated: number): string {
  if (reason !== "few-evaluated") return REASON[reason];
  if (evaluated === 0) return "no past forecast has been checked against what happened yet";
  const checked = evaluated === 1 ? "1 past forecast has" : `${evaluated} past forecasts have`;
  return `only ${checked} been checked against what happened, too few to judge (${MIN_EVALUATED_FORECASTS} needed)`;
}

const REASON: Record<Exclude<ForecastConfidenceReason, "few-evaluated">, string> = {
  "stale-throughput": `nothing was completed in the last ${STALE_THROUGHPUT_DAYS} days, and the forecast replays past throughput`,
  "no-completions": "this scope has never completed an item",
};

function methodHelp(days: number, trials: number): string {
  return `Runs ${trials.toLocaleString("en-US")} simulations of the remaining work. Each simulated day draws a completion count from this scope's actual daily throughput over its last ${days} days of history (the team's forecast history, set in Metric rules; shorter for a young scope), zero-throughput days included. Each bar is how many simulations finished on that date; the dashed lines mark P50 and P85.`;
}

/** The hit rate shows only with trust; too few evaluated is said once, in the low-confidence note. */
/**
 * What a P85 hit rate says, against the 85% a calibrated forecast hits: well above
 * means the ranges are wider than needed, well below that the dates came too early.
 */
function calibration(rate: number): string {
  const off = rate * 100 - 85;
  if (off >= 10) return ", against 85% expected: the ranges run wide, so the dates are cautious.";
  if (off <= -10) return ", against 85% expected: past dates were too early, so allow more time.";
  return ", close to the 85% expected.";
}

function Accuracy({ accuracy, trusted }: { accuracy: ForecastAccuracy; trusted: boolean }) {
  const n = accuracy.evaluated;
  if (!trusted || n < MIN_EVALUATED_FORECASTS || accuracy.p85_hit_rate === null) return null;
  return (
    <p className="max-w-prose text-sm text-pretty text-muted-foreground">
      Past forecasts within P85:{" "}
      <span className="font-mono tabular-nums">{Math.round(accuracy.p85_hit_rate * 100)}%</span>{" "}
      across {n} evaluated{calibration(accuracy.p85_hit_rate)}
    </p>
  );
}

/**
 * The evidence behind the dates, said once: completions counted, over the
 * forecast's own days (not the page's period, which can be far shorter), and how fresh.
 */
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
  const counted =
    completions === null
      ? "completions"
      : `${completions} ${completions === 1 ? "completion" : "completions"}`;
  return (
    <p className="text-xs text-muted-foreground">
      Based on {counted} in the last {days} days, not the period above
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
      <Label htmlFor="forecast-target">Chance of finishing by</Label>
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

/** The forecast fan, from the basis history and the simulations; null without either. */
function fanOf(
  history: { days: { day: string; done: number }[] } | undefined,
  forecast: Forecast,
  outcomes: Parameters<typeof forecastFan>[0]["outcomes"],
) {
  return forecastFan({
    history: history?.days ?? [],
    outcomes,
    windowEnd: forecast.window_end,
    remaining: forecast.remaining,
  });
}

const REMAINING_DEBOUNCE_MS = 400;
const FAN_LABEL =
  "Completion forecast: items finished so far, then the remaining items' finish dates as P15–P85 and P5–P95 bands around the median path. The P50, P85 and P95 dates are listed above it.";

/** A what-if backlog size: only a non-negative whole number counts; anything else is "no override". */
function parseRemaining(draft: string): number | undefined {
  return /^\d+$/.test(draft) ? Number(draft) : undefined;
}

function AssumeRemaining({
  real,
  draft,
  onDraft,
}: {
  real: number;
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
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
      />
      <span className="text-sm text-muted-foreground">Actual: {real}</span>
    </div>
  );
}

/** Why the dates changed, kept beside them (not in the fold) with the way back to the real backlog. */
function AssumedNote({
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
      {/* Always mounted: a live region added together with its first text may not be announced. */}
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {assumed === undefined
          ? null
          : busy
            ? "Updating…"
            : `Assuming ${assumed} remaining items instead of ${real}.`}
      </p>
      {draft !== "" ? (
        <Button variant="outline" size="sm" onClick={() => onDraft("")}>
          Use actual
        </Button>
      ) : null}
    </div>
  );
}

/** The what-if and the distribution, folded away: the dates above are the answer. */
function Explore({ children }: { children: ReactNode }) {
  return (
    <details>
      <summary className="w-fit cursor-pointer max-sm:py-3 rounded-xs text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        Explore the forecast
      </summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}

/** Every open item on the history's last day (the CFD's To do plus In progress). */
function openToday(days: { todo: number; in_progress: number }[] | undefined) {
  const last = days?.at(-1);
  return last ? last.todo + last.in_progress : undefined;
}

/** The net pace describes the real backlog, so a what-if or an empty backlog drops it. */
function shownNetPace(netPace: NetPace | null | undefined, remaining: number, assumed?: number) {
  return assumed === undefined && remaining > 0 ? (netPace ?? null) : null;
}

/** The net pace under the fan. With a date to plan on, the verdict already says the dates assume no new work. */
function NetNote({ note, planOn }: { note?: string | null; planOn: boolean }) {
  if (!note) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {planOn ? null : `${NO_NEW_WORK}. `}
      {note}
    </p>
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
  netNote,
  netPace,
  clears,
  ranged,
}: {
  netNote?: string | null;
  netPace?: NetPace | null;
  clears?: boolean | null;
  ranged?: boolean;
  forecast: Forecast;
  /** The real backlog size, shown beside the what-if input. */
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
  const pace = shownNetPace(netPace, forecast.remaining, assumed);
  if (!completion) return <ChartEmpty>Not enough delivery history to forecast.</ChartEmpty>;
  const confidence = forecastConfidence(forecast, accuracy, new Date());
  const completions = history.data
    ? history.data.buckets.reduce((sum, b) => sum + b.completed, 0)
    : null;
  const fan = fanOf(history.data, forecast, completion.outcomes);
  const { rows, marks } = forecastDistribution(completion.outcomes, forecast.window_end, {
    p50Date: completion.p50_date,
    p85Date: completion.p85_date,
    targetDate: target,
  });
  return (
    <>
      <ForecastVerdict
        wontClear={clears === false && forecast.remaining > 0}
        ranged={ranged}
        pace={pace}
        p85={completion.p85_date}
      />
      <AssumedNote real={real} draft={draft} onDraft={onDraft} assumed={assumed} busy={busy} />
      <FinishDates
        remaining={forecast.remaining}
        completion={completion}
        pace={pace}
        actual={assumed === undefined ? undefined : real}
        open={openToday(history.data?.days)}
        counted={forecast.counted_state_types}
      />
      <ForecastFan fan={fan} label={FAN_LABEL} />
      {forecast.remaining > 0 ? <NetNote note={netNote} planOn={pace !== null} /> : null}
      <Evidence completions={completions} days={days} dataAsOf={history.data?.data_as_of ?? null} />
      {confidence.level === "low" ? (
        <p role="note" className="text-sm font-medium">
          Low confidence:{" "}
          {confidence.reasons.map((r) => reasonText(r, accuracy?.evaluated ?? 0)).join("; and ")}.
        </p>
      ) : null}
      {accuracy ? <Accuracy accuracy={accuracy} trusted={confidence.level === "ok"} /> : null}
      <Explore>
        <AssumeRemaining real={real} draft={draft} onDraft={onDraft} />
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
      </Explore>
    </>
  );
}

/** Completion forecast: when the remaining work finishes, and how far to trust it. */
export function ForecastSection({
  scope,
  filters,
  forecast,
  netNote,
  netPace,
  clears,
  ranged,
}: {
  /** The net-pace month beside the P85 date, when worth saying. */
  netPace?: NetPace | null;
  /** A custom range is selected: the pace is that range's. */
  ranged?: boolean;
  /** False when the backlog isn't shrinking at this pace, so the dates are conditional. */
  clears?: boolean | null;
  scope: Required<Pick<MetricsScope, "teamId">>;
  filters: MetricsFilters;
  /** Net-pace sentence when the forecast's no-new-work assumption is a stretch. */
  netNote?: string | null;
  /** The page's one forecast query (the diagram reads the same one). */
  forecast: UseQueryResult<Forecast>;
}) {
  const [target, setTarget] = useState<string>();
  // The what-if lives in the URL (?assume=), so a reload or a shared link keeps it.
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState(() => params.get("assume") ?? "");
  const [assumed, setAssumed] = useState(() => parseRemaining(draft));
  useEffect(() => {
    const timer = setTimeout(() => setAssumed(parseRemaining(draft)), REMAINING_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  const wanted = assumed === undefined ? null : String(assumed);
  const inUrl = params.get("assume");
  useEffect(() => {
    // Only on a real change: setParams navigates, even to the same URL.
    if (inUrl === wanted) return;
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (wanted === null) next.delete("assume");
        else next.set("assume", wanted);
        return next;
      },
      { replace: true },
    );
  }, [wanted, inUrl, setParams]);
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
          <ChartCard
            id="forecast"
            title="Completion forecast"
            help={[help, ...FINISH_HELP]}
            description={firstSentence(help)}
          >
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
              netNote={netNote}
              netPace={netPace}
              clears={clears}
              ranged={ranged}
            />
          </ChartCard>
        );
      }}
    </QuerySection>
  );
}
