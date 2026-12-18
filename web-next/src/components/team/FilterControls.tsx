import { ChevronDown } from "lucide-react";

import type { MetricsFilters } from "@/api/metrics";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { localIso } from "@/lib/metricsFilters";
import { STATS_WINDOW_DAYS } from "@/lib/windows";

const PERIODS = [
  ...[7, 14, 30, 90, 180].map((days) => ({ value: String(days), label: `Last ${days} days` })),
  { value: "custom", label: "Custom range" },
];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Window preset select, plus numeric start/end inputs while a custom range is set. */
export function PeriodControl({
  filters,
  onChange,
}: {
  filters: MetricsFilters;
  onChange: (next: MetricsFilters) => void;
}) {
  const { start, end, windowDays, ...itemFilters } = filters;
  const custom = Boolean(start && end);
  const value = custom ? "custom" : String(windowDays ?? STATS_WINDOW_DAYS);
  const pick = (next: string | null) => {
    if (next !== "custom") return onChange({ ...itemFilters, windowDays: Number(next) });
    const today = new Date();
    const days = windowDays ?? STATS_WINDOW_DAYS;
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1));
    onChange({ ...itemFilters, start: localIso(from), end: localIso(today) });
  };
  const setBound = (bound: "start" | "end", next: string) => {
    if (!ISO_DAY.test(next) || !start || !end) return;
    // A bound typed past the other one moves it along: the range never runs backwards, and the
    // typed day is never silently dropped (a controlled input would snap back with no word).
    const range =
      bound === "start"
        ? { start: next, end: next > end ? next : end }
        : { start: next < start ? next : start, end: next };
    onChange({ ...itemFilters, ...range });
  };
  return (
    <>
      <Select value={value} onValueChange={pick} items={PERIODS}>
        <SelectTrigger aria-label="Analysis period" className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIODS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {custom ? (
        <div role="group" aria-label="Custom date range" className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="Range start"
            value={start}
            max={end}
            onChange={(e) => setBound("start", e.target.value)}
            className="w-36"
          />
          <span aria-hidden className="text-muted-foreground">
            –
          </span>
          <Input
            type="date"
            aria-label="Range end"
            value={end}
            min={start}
            onChange={(e) => setBound("end", e.target.value)}
            className="w-36"
          />
        </div>
      ) : null}
    </>
  );
}

/** A multi-choice filter as a menu of checkboxes; `summary` is the button text. */
export function CheckFilter({
  label,
  summary,
  options,
  selected,
  onChange,
  labelOf = (option) => option,
}: {
  label: string;
  summary: string;
  options: string[];
  labelOf?: (option: string) => string;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (option: string, on: boolean) =>
    onChange(on ? [...selected, option] : selected.filter((s) => s !== option));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" aria-label={`${label}: ${summary}`} />}
      >
        {summary}
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {options.length === 0 ? <DropdownMenuLabel>None to choose from</DropdownMenuLabel> : null}
          {options.map((option) => (
            <DropdownMenuCheckboxItem
              key={option}
              checked={selected.includes(option)}
              onCheckedChange={(on) => toggle(option, on)}
            >
              {labelOf(option)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
