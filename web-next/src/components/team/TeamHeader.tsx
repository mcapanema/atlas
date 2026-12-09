import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { MetricsFilters } from "@/api/metrics";
import type { Team } from "@/api/teams";
import { BandWord } from "@/components/team/BandWord";
import type { Headline } from "@/lib/headline";
import { CheckFilter, PeriodControl } from "@/components/team/FilterControls";
import { Button } from "@/components/ui/button";
import { TeamSyncButton } from "@/components/team/TeamSyncButton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/components/ui/use-mobile";
import { stateCategory } from "@/lib/stateCategory";
import { hasActiveFilters } from "@/lib/metricsFilters";
import type { Freshness } from "@/lib/readings";

const TYPES = ["story", "task", "bug", "spike", "other"];

const typesSummary = (n: number) => (n === 0 ? "All types" : `${n} ${n === 1 ? "type" : "types"}`);
const statesSummary = (n: number) => (n === 0 ? "Exclude states" : `Excluding ${n}`);

/** The stale stamp is watch-tone text: #a36700 on #fbfbfc is about 4.5:1, a bare AA pass, so keep the weight and the words. */
function FreshnessStamp({ fresh }: { fresh: Freshness }) {
  if (!fresh.stale) return <span>{fresh.label}</span>;
  return (
    <span className="inline-flex items-center gap-1 font-medium text-status-watch">
      <TriangleAlert aria-hidden className="size-3.5" />
      {fresh.label} · may be out of date
    </span>
  );
}

/** What got worse in the watch tone (a word carries it, not only the tint), then the rest. */
function HeadlineText({ headline: { risk, rest } }: { headline: Headline }) {
  return (
    <>
      {risk ? (
        <BandWord tone="watch" size="text-lg">
          {risk}
        </BandWord>
      ) : null}
      {risk && rest ? " " : null}
      {rest ? <span className="text-muted-foreground">{rest}</span> : null}
    </>
  );
}

/** Copies the summary; the polite status says how it went for 2 s. A missing clipboard counts as a failed write. */
function CopySummary({ summary }: { summary: string }) {
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setNote("Copied");
    } catch {
      setNote("Couldn't copy");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(""), 2000);
  };
  // The result swaps the button's own label, so the row never changes width; the
  // sr-only status carries the polite announcement.
  return (
    <div className="flex min-w-32">
      <Button variant="outline" className="w-full" onClick={() => void copy()}>
        {note || "Copy summary"}
      </Button>
      <span role="status" className="sr-only">
        {note}
      </span>
    </div>
  );
}

function ResetButton({ onReset }: { onReset: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="outline" onClick={onReset}>
            Reset
          </Button>
        }
      />
      <TooltipContent>Back to the last 30 days, all types and no excluded states.</TooltipContent>
    </Tooltip>
  );
}

/** How many item filters are on: each selected type and each excluded state. */
function activeItemFilters(filters: MetricsFilters): number {
  return (filters.types?.length ?? 0) + (filters.excludeStates?.length ?? 0);
}

/**
 * The item filters inline, or on a phone behind one Filters button in a bottom sheet: inline
 * they wrapped to four rows and took half the first screen.
 */
function PhoneSheet({ on, children }: { on: number; children: ReactNode }) {
  const phone = useIsMobile();
  if (!phone) return children;
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>
        {on > 0 ? `Filters (${on} on)` : "Filters"}
      </SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>
        <div className="flex flex-col items-start gap-2 px-4 pb-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

/** The period on screen, whether a new one is loading, and how fresh the data is. */
function PeriodLine({
  period,
  fresh,
  refreshing,
}: {
  period: string | null;
  fresh: Freshness | null;
  refreshing: boolean;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
      {period ? <span>{period}</span> : null}
      {/* Always mounted, so screen readers announce the text when it appears. */}
      <span aria-live="polite" className="font-medium text-foreground">
        {refreshing ? "Updating to the new period…" : ""}
      </span>
      {fresh ? <FreshnessStamp fresh={fresh} /> : null}
    </p>
  );
}

/** The page's lead: headline, then team, period and item filters, with Sync last. */
export function TeamHeader({
  teams,
  team,
  filters,
  states,
  headline,
  period,
  fresh,
  summary,
  refreshing = false,
  onTeamChange,
  onFiltersChange,
}: {
  teams: Team[];
  team: Team;
  filters: MetricsFilters;
  states: string[];
  headline: Headline | null;
  period: string | null;
  fresh: Freshness | null;
  /** Paste-ready text for Copy summary; the button is hidden without it. */
  summary?: string | null;
  /** A new period or filter is loading; the reading on screen is still the old one. */
  refreshing?: boolean;
  onTeamChange: (id: string) => void;
  onFiltersChange: (next: MetricsFilters) => void;
}) {
  // Alphabetical: the Select's own type-ahead then lands where the eye expects.
  const teamItems = teams
    .map((t) => ({ value: t.id, label: t.name }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  const choose = (key: "types" | "excludeStates") => (next: string[]) =>
    onFiltersChange({ ...filters, [key]: next.length ? next : undefined });
  return (
    <header className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{team.name}</h1>
      <p className="min-h-21 max-w-prose text-lg font-medium text-balance md:min-h-14">
        {headline ? <HeadlineText headline={headline} /> : null}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={team.id} onValueChange={(id) => id && onTeamChange(id)} items={teamItems}>
          <SelectTrigger aria-label="Team" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {teamItems.map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <PeriodControl filters={filters} onChange={onFiltersChange} />
        <PhoneSheet on={activeItemFilters(filters)}>
          <CheckFilter
            label="Work item types"
            summary={typesSummary(filters.types?.length ?? 0)}
            options={TYPES}
            labelOf={(t) => t.charAt(0).toUpperCase() + t.slice(1)}
            selected={filters.types ?? []}
            onChange={choose("types")}
          />
          <CheckFilter
            label="Excluded states"
            summary={statesSummary(filters.excludeStates?.length ?? 0)}
            options={states.filter((s) => {
              const category = stateCategory(s, states);
              return category !== "done" && category !== "canceled";
            })}
            selected={filters.excludeStates ?? []}
            onChange={choose("excludeStates")}
          />
          {hasActiveFilters(filters) ? <ResetButton onReset={() => onFiltersChange({})} /> : null}
        </PhoneSheet>
        {summary && !refreshing ? <CopySummary summary={summary} /> : null}
        <div className="ml-auto">
          {/* Keyed: one team's sync result must not carry over to the next. */}
          <TeamSyncButton key={team.id} team={team} />
        </div>
      </div>
      <PeriodLine period={period} fresh={fresh} refreshing={refreshing} />
    </header>
  );
}
